import "server-only";

import type { PlatformKey } from "@/lib/platforms";

export type ValidationResult = {
  /** Credentials enriched with IDs discovered from the live API. */
  credentials: Record<string, string>;
  label: string;
};

const graphVersion = () => process.env.META_GRAPH_VERSION || "v26.0";

function requireFields(credentials: Record<string, string>, fields: string[]) {
  const missing = fields.filter((field) => !credentials[field]?.trim());
  if (missing.length) {
    throw new Error(`Missing required field${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`);
  }
}

async function getJson(url: string, headers: Record<string, string>): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, data };
}

function apiMessage(data: Record<string, unknown>, fallback: string): string {
  const error = data.error as { message?: string } | undefined;
  const errors = data.errors as Array<{ detail?: string; title?: string }> | undefined;
  return error?.message ?? errors?.[0]?.detail ?? errors?.[0]?.title ?? fallback;
}

export async function validateCredentials(
  platform: PlatformKey,
  credentials: Record<string, string>,
): Promise<ValidationResult> {
  switch (platform) {
    case "instagram": {
      requireFields(credentials, ["accessToken"]);
      const token = credentials.accessToken;
      const headers = { Authorization: `Bearer ${token}` };
      let userId = "";
      let name = "";

      if (credentials.igAccountId) {
        const accountResult = await getJson(
          `https://graph.facebook.com/${graphVersion()}/${credentials.igAccountId}?fields=id,username,name`,
          headers,
        );
        if (accountResult.ok) {
          userId = String(accountResult.data.id ?? credentials.igAccountId);
          name = String(accountResult.data.username ?? accountResult.data.name ?? "");
        }
      }

      if (!userId) {
        const igResult = await getJson(
          `https://graph.instagram.com/${graphVersion()}/me?fields=id,username`,
          headers,
        );
        userId = igResult.ok ? String(igResult.data.id ?? "") : "";
        name = igResult.ok && igResult.data.username ? String(igResult.data.username) : "";
      }

      if (!userId) {
        const fbResult = await getJson(`https://graph.facebook.com/${graphVersion()}/me?fields=id,name`, headers);
        if (!fbResult.ok) {
          throw new Error(`Instagram token rejected: ${apiMessage(fbResult.data, "invalid access token")}`);
        }
        userId = String(fbResult.data.id ?? "");
        name = String(fbResult.data.name ?? "");
      }

      return {
        credentials: { ...credentials, igAccountId: credentials.igAccountId || userId },
        label: name ? `Instagram · ${name}` : "Instagram",
      };
    }

    case "whatsapp": {
      requireFields(credentials, ["accessToken", "phoneNumberId"]);
      const result = await getJson(
        `https://graph.facebook.com/${graphVersion()}/${credentials.phoneNumberId}?fields=verified_name,display_phone_number`,
        { Authorization: `Bearer ${credentials.accessToken}` },
      );
      if (!result.ok) {
        throw new Error(`WhatsApp credentials rejected: ${apiMessage(result.data, "check the token and phone number ID")}`);
      }
      const name = result.data.verified_name ? String(result.data.verified_name) : "";
      return {
        credentials: { ...credentials, displayName: credentials.displayName || name },
        label: name ? `WhatsApp · ${name}` : "WhatsApp",
      };
    }

    case "x": {
      requireFields(credentials, ["accessToken"]);
      const result = await getJson("https://api.x.com/2/users/me", {
        Authorization: `Bearer ${credentials.accessToken}`,
      });
      if (!result.ok) {
        throw new Error(`X token rejected: ${apiMessage(result.data, "check dm.read / dm.write access")}`);
      }
      const id = String(result.data.id ?? "");
      const username = result.data.username ? String(result.data.username) : "";
      return {
        credentials: {
          ...credentials,
          userId: credentials.userId || id,
          displayName: credentials.displayName || (username ? `@${username}` : ""),
        },
        label: username ? `X · @${username}` : "X",
      };
    }

    case "linkedin": {
      requireFields(credentials, ["accessToken"]);
      const result = await getJson("https://api.linkedin.com/v2/userinfo", {
        Authorization: `Bearer ${credentials.accessToken}`,
      });
      if (!result.ok) {
        throw new Error(`LinkedIn token rejected: ${apiMessage(result.data, "partner Messages API access may be required")}`);
      }
      const name = result.data.name ? String(result.data.name) : "";
      return {
        credentials: { ...credentials, displayName: credentials.displayName || name },
        label: name ? `LinkedIn · ${name}` : "LinkedIn",
      };
    }

    case "sms": {
      requireFields(credentials, ["accountSid", "authToken", "fromNumber"]);
      const auth = Buffer.from(`${credentials.accountSid}:${credentials.authToken}`).toString("base64");
      const result = await getJson(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(credentials.accountSid)}.json`,
        { Authorization: `Basic ${auth}` },
      );
      if (!result.ok) {
        throw new Error(`Twilio credentials rejected: ${apiMessage(result.data, "check SID, token and number ownership")}`);
      }
      const friendly = result.data.friendly_name ? String(result.data.friendly_name) : "";
      return {
        credentials,
        label: `SMS · ${credentials.fromNumber}${friendly ? ` (${friendly})` : ""}`,
      };
    }
  }
}
