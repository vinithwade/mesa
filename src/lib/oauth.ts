import "server-only";

import {
  isOAuthPlatform,
  OAUTH_PROVIDERS,
  type OAuthPlatform,
} from "@/lib/oauth-client";

export type InstagramFlow = "instagram" | "facebook";

type OAuthConfig = {
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  scope: string;
};

export const graphApiVersion = () => process.env.META_GRAPH_VERSION || "v26.0";

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function callbackUrl(platform: OAuthPlatform): string {
  return `${appUrl()}/api/oauth/${platform}/callback`;
}

export { isOAuthPlatform };

function instagramCredentials(flow: InstagramFlow) {
  if (flow === "instagram") {
    return {
      clientId: process.env.META_INSTAGRAM_APP_ID || process.env.META_APP_ID || "",
      clientSecret: process.env.META_INSTAGRAM_APP_SECRET || process.env.META_APP_SECRET || "",
    };
  }
  return {
    clientId: process.env.META_APP_ID || "",
    clientSecret: process.env.META_APP_SECRET || "",
  };
}

export function getOAuthConfig(
  platform: OAuthPlatform,
  flow: InstagramFlow = "instagram",
): OAuthConfig | null {
  const envPrefix = platform === "instagram" ? "META" : platform.toUpperCase();
  const credentials =
    platform === "instagram"
      ? instagramCredentials(flow)
      : {
          clientId: process.env[`${envPrefix}_CLIENT_ID`] || "",
          clientSecret: process.env[`${envPrefix}_CLIENT_SECRET`] || "",
        };
  const { clientId, clientSecret } = credentials;
  if (!clientId || !clientSecret) return null;

  if (platform === "instagram") {
    if (flow === "instagram") {
      return {
        clientId,
        clientSecret,
        authorizeUrl: "https://www.instagram.com/oauth/authorize",
        scope: "instagram_business_basic,instagram_business_manage_messages",
      };
    }
    return {
      clientId,
      clientSecret,
      authorizeUrl: `https://www.facebook.com/${graphApiVersion()}/dialog/oauth`,
      scope: "instagram_basic,instagram_manage_messages,pages_show_list,pages_manage_metadata,pages_read_engagement",
    };
  }
  if (platform === "x") {
    return {
      clientId,
      clientSecret,
      authorizeUrl: "https://x.com/i/oauth2/authorize",
      scope: "dm.read dm.write tweet.read users.read offline.access",
    };
  }
  return {
    clientId,
    clientSecret,
    authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
    scope: "messaging",
  };
}

export function configuredOAuthProviders(): OAuthPlatform[] {
  return OAUTH_PROVIDERS.filter((platform) =>
    platform === "instagram"
      ? Boolean(getOAuthConfig("instagram", "instagram") || getOAuthConfig("instagram", "facebook"))
      : Boolean(getOAuthConfig(platform)),
  );
}

export function buildAuthorizeUrl(
  platform: OAuthPlatform,
  config: OAuthConfig,
  state: string,
  codeChallenge?: string,
): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: callbackUrl(platform),
    scope: config.scope,
    state,
  });
  if (codeChallenge) {
    params.set("code_challenge", codeChallenge);
    params.set("code_challenge_method", "s256");
  }
  return `${config.authorizeUrl}?${params}`;
}

export async function exchangeCode(
  platform: OAuthPlatform,
  config: OAuthConfig,
  code: string,
  codeVerifier?: string,
  flow: InstagramFlow = "instagram",
): Promise<{ accessToken: string; refreshToken?: string; userId?: string }> {
  if (platform === "instagram" && flow === "instagram") {
    const body = new FormData();
    body.set("client_id", config.clientId);
    body.set("client_secret", config.clientSecret);
    body.set("grant_type", "authorization_code");
    body.set("redirect_uri", callbackUrl(platform));
    body.set("code", code);

    const response = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await response.json().catch(() => ({}))) as {
      data?: Array<{ access_token?: string; user_id?: string }>;
      error_message?: string;
      error?: { message?: string };
    };
    const shortLived = data.data?.[0];
    if (!response.ok || !shortLived?.access_token) {
      throw new Error(data.error_message ?? data.error?.message ?? "Instagram did not return an access token.");
    }

    const longLivedParams = new URLSearchParams({
      grant_type: "ig_exchange_token",
      client_secret: config.clientSecret,
      access_token: shortLived.access_token,
    });
    const longLived = await fetch(`https://graph.instagram.com/access_token?${longLivedParams}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
      .then((result) => result.json().catch(() => ({})))
      .catch(() => ({}) as { access_token?: string });

    return {
      accessToken: (longLived as { access_token?: string }).access_token || shortLived.access_token,
      userId: shortLived.user_id,
    };
  }

  if (platform === "instagram") {
    const params = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: callbackUrl(platform),
      code,
    });
    const response = await fetch(`https://graph.facebook.com/${graphApiVersion()}/oauth/access_token?${params}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await response.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
    if (!response.ok || !data.access_token) {
      throw new Error(data.error?.message ?? "Meta did not return an access token.");
    }
    const exchange = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      fb_exchange_token: data.access_token,
    });
    const longLived = await fetch(`https://graph.facebook.com/${graphApiVersion()}/oauth/access_token?${exchange}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }).then((result) => result.json().catch(() => ({})));
    const accessToken = (longLived as { access_token?: string }).access_token || data.access_token;
    return { accessToken };
  }

  if (platform === "x") {
    const auth = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    const response = await fetch("https://api.x.com/2/oauth2/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: callbackUrl(platform),
        code_verifier: codeVerifier || "",
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!response.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || "X did not return an access token.");
    }
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  }

  const response = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl(platform),
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "LinkedIn did not return an access token.");
  }
  return { accessToken: data.access_token };
}
