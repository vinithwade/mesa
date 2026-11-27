export const PLATFORMS = ["instagram", "x", "linkedin", "sms", "whatsapp"] as const;

export type PlatformKey = (typeof PLATFORMS)[number];

export type CredentialField = {
  key: string;
  label: string;
  placeholder: string;
  help?: string;
  secret?: boolean;
};

export type PlatformInfo = {
  key: PlatformKey;
  name: string;
  short: string;
  color: string;
  tint: string;
  fields: CredentialField[];
  docs: string;
  setupNote: string;
  mode: "webhook" | "polling" | "webhook-and-send";
};

export const PLATFORM_INFO: Record<PlatformKey, PlatformInfo> = {
  instagram: {
    key: "instagram",
    name: "Instagram",
    short: "IG",
    color: "#e1306c",
    tint: "rgba(225,48,108,0.16)",
    mode: "webhook",
    docs: "https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api",
    setupNote:
      "Use Continue with Instagram for an Instagram Professional account — no Facebook Page linking required. The app requests instagram_business_manage_messages and subscribes the messages webhook. If your account is linked to a Facebook Page, you can use the Facebook Page flow instead; manual setup needs a Page access token.",
    fields: [
      {
        key: "accessToken",
        label: "Access token",
        placeholder: "IGAA... or EAAJ...",
        secret: true,
        help: "Instagram user token (Instagram Login) or Facebook Page token with messaging permission.",
      },
      {
        key: "igAccountId",
        label: "Instagram account ID",
        placeholder: "1784140...",
        help: "Your Instagram Professional account ID (the webhook entry id).",
      },
    ],
  },
  whatsapp: {
    key: "whatsapp",
    name: "WhatsApp",
    short: "WA",
    color: "#25d366",
    tint: "rgba(37,211,102,0.16)",
    mode: "webhook",
    docs: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started",
    setupNote:
      "Uses the WhatsApp Business Cloud API: a Meta app, a verified business, a phone number ID and a system user token. Incoming messages arrive by webhook; free-form replies are only allowed inside the 24-hour customer service window.",
    fields: [
      {
        key: "accessToken",
        label: "Access token",
        placeholder: "EAAG...",
        secret: true,
      },
      {
        key: "phoneNumberId",
        label: "Phone number ID",
        placeholder: "106540352242922",
      },
      {
        key: "displayName",
        label: "Display name",
        placeholder: "My business",
      },
    ],
  },
  x: {
    key: "x",
    name: "X / Twitter",
    short: "X",
    color: "#e7e9ea",
    tint: "rgba(231,233,234,0.12)",
    mode: "polling",
    docs: "https://docs.x.com/x-api/direct-messages/manage/introduction",
    setupNote:
      "Requires an X developer app with user-context OAuth 2.0 and the dm.read / dm.write scopes (paid API access). Incoming DMs are fetched by polling /api/sync, since X has no public DM webhook.",
    fields: [
      {
        key: "accessToken",
        label: "User access token",
        placeholder: "AAAA...",
        secret: true,
        help: "OAuth 2.0 user token — app-only bearer tokens cannot access DMs.",
      },
      {
        key: "displayName",
        label: "Display name",
        placeholder: "@yourhandle",
      },
      {
        key: "userId",
        label: "Your X user ID (optional)",
        placeholder: "2244994945",
        help: "Used to tell your own messages apart from incoming ones when polling.",
      },
    ],
  },
  linkedin: {
    key: "linkedin",
    name: "LinkedIn",
    short: "in",
    color: "#0a66c2",
    tint: "rgba(10,102,194,0.18)",
    mode: "polling",
    docs: "https://developer.linkedin.com/product-catalog",
    setupNote:
      "LinkedIn's Messages API is restricted to approved partners. This adapter makes the real API call, but it will return 403 unless your developer app has been granted messaging access.",
    fields: [
      {
        key: "accessToken",
        label: "Access token",
        placeholder: "AQV...",
        secret: true,
      },
      {
        key: "displayName",
        label: "Display name",
        placeholder: "Your name",
      },
    ],
  },
  sms: {
    key: "sms",
    name: "SMS",
    short: "SMS",
    color: "#8b7cf6",
    tint: "rgba(139,124,246,0.16)",
    mode: "webhook",
    docs: "https://www.twilio.com/docs/messaging/quickstart",
    setupNote:
      "Uses Twilio. Add a Twilio phone number and point its incoming-message webhook to /api/webhooks/sms. Outbound messages are sent with your Account SID and Auth Token.",
    fields: [
      {
        key: "accountSid",
        label: "Account SID",
        placeholder: "AC...",
      },
      {
        key: "authToken",
        label: "Auth token",
        placeholder: "••••••••••••",
        secret: true,
      },
      {
        key: "fromNumber",
        label: "Twilio phone number",
        placeholder: "+15551234567",
        help: "E.164 format. Incoming webhooks are matched against this number.",
      },
    ],
  },
};

export function isPlatform(value: string): value is PlatformKey {
  return (PLATFORMS as readonly string[]).includes(value);
}
