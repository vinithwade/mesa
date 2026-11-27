import { NextRequest, NextResponse } from "next/server";
import { encryptJson } from "@/lib/crypto";
import { db } from "@/lib/db";
import {
  appUrl,
  exchangeCode,
  getOAuthConfig,
  graphApiVersion,
  isOAuthPlatform,
  type InstagramFlow,
} from "@/lib/oauth";
import { PLATFORM_INFO } from "@/lib/platforms";
import { validateCredentials } from "@/lib/validation";

type RouteParams = { params: Promise<{ platform: string }> };

const STATE_PATTERN = /^[a-f0-9]{48}$/;

function redirectWithError(message: string) {
  return NextResponse.redirect(`${appUrl()}/?error=${encodeURIComponent(message)}`);
}

type MetaPage = {
  id?: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: { id?: string };
};

function metaMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object") return fallback;
  const error = (data as { error?: { message?: string } }).error;
  return error?.message ?? fallback;
}

async function instagramCredentials(userToken: string): Promise<{
  credentials: Record<string, string>;
  warning?: string;
}> {
  const accountsUrl = new URL(`https://graph.facebook.com/${graphApiVersion()}/me/accounts`);
  accountsUrl.searchParams.set("fields", "id,name,access_token,instagram_business_account");
  accountsUrl.searchParams.set("access_token", userToken);

  const accountsResponse = await fetch(accountsUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const accountsData = (await accountsResponse.json().catch(() => ({}))) as {
    data?: MetaPage[];
  };
  if (!accountsResponse.ok) {
    throw new Error(
      `Instagram could not load your Facebook Pages: ${metaMessage(accountsData, "grant pages_show_list and reconnect")}.`,
    );
  }

  const page = accountsData.data?.find((item) => item.instagram_business_account?.id);
  const igAccountId = page?.instagram_business_account?.id;
  if (!page?.id || !igAccountId) {
    throw new Error(
      "No Instagram Professional account linked to a Facebook Page was found. Link them in Instagram, grant pages_show_list, then reconnect.",
    );
  }
  if (!page.access_token) {
    throw new Error("Meta did not return a Page access token. Grant pages_show_list and reconnect.");
  }

  const subscribeUrl = new URL(`https://graph.facebook.com/${graphApiVersion()}/${page.id}/subscribed_apps`);
  subscribeUrl.searchParams.set("subscribed_fields", "messages");
  subscribeUrl.searchParams.set("access_token", page.access_token);
  const subscribeResponse = await fetch(subscribeUrl, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const subscribeData = (await subscribeResponse.json().catch(() => ({}))) as { success?: boolean };
  const warning =
    !subscribeResponse.ok || subscribeData.success === false
      ? `Connected, but the messages webhook could not be subscribed: ${metaMessage(subscribeData, "check the messages field and Page permissions")}.`
      : undefined;

  return {
    credentials: {
      accessToken: page.access_token,
      igAccountId,
      pageId: page.id,
      ...(page.name ? { displayName: page.name } : {}),
    },
    warning,
  };
}

async function subscribeInstagramLogin(token: string, igAccountId: string): Promise<string | undefined> {
  const subscribeUrl = new URL(
    `https://graph.instagram.com/${graphApiVersion()}/${igAccountId}/subscribed_apps`,
  );
  subscribeUrl.searchParams.set("subscribed_fields", "messages");
  subscribeUrl.searchParams.set("access_token", token);

  const response = await fetch(subscribeUrl, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as { success?: boolean };
  if (!response.ok || data.success === false) {
    return `Connected, but the messages webhook could not be subscribed: ${metaMessage(data, "check that the messages field is enabled for Instagram Login")}.`;
  }
  return undefined;
}

export async function GET(request: NextRequest, context: RouteParams) {
  const { platform } = await context.params;
  if (!isOAuthPlatform(platform)) return redirectWithError("Unknown provider.");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const providerError = url.searchParams.get("error_description") || url.searchParams.get("error");

  if (state && STATE_PATTERN.test(state) && providerError) {
    await db.oauthState.deleteMany({ where: { state } });
  }
  if (providerError) return redirectWithError(providerError);
  if (!code || !state) return redirectWithError("The provider did not return an authorization code.");
  if (!STATE_PATTERN.test(state)) return redirectWithError("Invalid sign-in state. Please try again.");

  const stored = await db.oauthState.findUnique({ where: { state } });
  await db.oauthState.deleteMany({ where: { state } });
  if (!stored || stored.expiresAt < new Date()) {
    return redirectWithError("The sign-in session expired. Please try again.");
  }

  const flow: InstagramFlow = stored.flow === "facebook" ? "facebook" : "instagram";
  const config = getOAuthConfig(platform, flow);
  if (!config) return redirectWithError(`${platform} OAuth is not configured.`);

  try {
    const tokens = await exchangeCode(platform, config, code, stored.verifier ?? undefined, flow);
    const credentials: Record<string, string> = { accessToken: tokens.accessToken };
    if (tokens.refreshToken) credentials.refreshToken = tokens.refreshToken;

    let warning: string | undefined;
    if (platform === "instagram" && flow === "instagram") {
      if (!tokens.userId) throw new Error("Instagram did not return an account ID. Please try again.");
      credentials.igAccountId = tokens.userId;
      warning = await subscribeInstagramLogin(tokens.accessToken, tokens.userId);
    } else if (platform === "instagram") {
      const instagram = await instagramCredentials(tokens.accessToken);
      Object.assign(credentials, instagram.credentials);
      warning = instagram.warning;
    }

    const verified = await validateCredentials(platform, credentials);
    const label = `${PLATFORM_INFO[platform].name} · OAuth`;
    await db.account.upsert({
      where: { platform_label: { platform, label } },
      create: {
        platform,
        label,
        credentials: encryptJson(verified.credentials),
        status: "connected",
        lastError: warning ?? null,
      },
      update: {
        credentials: encryptJson(verified.credentials),
        status: "connected",
        lastError: warning ?? null,
      },
    });

    return NextResponse.redirect(`${appUrl()}/?connected=${platform}`);
  } catch (error) {
    return redirectWithError(error instanceof Error ? error.message : "Could not complete sign-in.");
  }
}
