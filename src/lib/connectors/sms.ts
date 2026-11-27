import type { Connector, IncomingMessage } from "./types";

export const smsConnector: Connector = {
  platform: "sms",

  async send({ credentials, conversationExternalId, text }) {
    const { accountSid, authToken, fromNumber } = credentials;
    if (!accountSid || !authToken || !fromNumber) {
      throw new Error("Twilio Account SID, Auth Token and from number are required.");
    }
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
    const body = new URLSearchParams({
      To: conversationExternalId,
      From: fromNumber,
      Body: text,
    });

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      },
    );
    const data = (await response.json().catch(() => ({}))) as {
      sid?: string;
      message?: string;
      status?: string;
    };
    if (!response.ok) throw new Error(data.message ?? `Twilio returned ${response.status}`);
    return { externalId: data.sid, status: data.status ?? "sent" };
  },

  async fetch(credentials): Promise<IncomingMessage[]> {
    const { accountSid, authToken, fromNumber } = credentials;
    if (!accountSid || !authToken) return [];
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json?PageSize=50`,
      {
        headers: { Authorization: `Basic ${auth}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (!response.ok) throw new Error(`Twilio sync failed with ${response.status}`);
    const data = (await response.json().catch(() => ({}))) as {
      messages?: Array<{
        sid?: string;
        from?: string;
        to?: string;
        body?: string;
        direction?: string;
        date_sent?: string;
        status?: string;
      }>;
    };

    return (data.messages ?? [])
      .filter((message) => message.sid && message.body && message.status !== "failed")
      .map((message) => {
        const inbound = message.direction === "inbound";
        const otherParty = inbound ? message.from : message.to;
        return {
          platform: "sms" as const,
          accountHint: inbound ? message.to : message.from,
          externalConversationId: otherParty ?? "unknown",
          title: otherParty ?? "Unknown number",
          externalMessageId: message.sid!,
          text: message.body!,
          createdAt: new Date(message.date_sent ?? Date.now()),
          direction: inbound ? ("in" as const) : ("out" as const),
        };
      })
      .filter((message) => message.direction === "in" || message.accountHint === fromNumber);
  },

  parseWebhook(rawBody: string): IncomingMessage[] {
    const params = new URLSearchParams(rawBody);
    const from = params.get("From");
    const to = params.get("To");
    const body = params.get("Body");
    const sid = params.get("MessageSid");
    if (!from || !body || !sid) return [];

    return [
      {
        platform: "sms",
        accountHint: to ?? undefined,
        externalConversationId: from,
        title: from,
        externalMessageId: sid,
        text: body,
        createdAt: new Date(),
        direction: "in",
      },
    ];
  },
};
