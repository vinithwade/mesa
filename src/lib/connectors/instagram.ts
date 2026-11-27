import type { Connector, IncomingMessage } from "./types";

const graphVersion = () => process.env.META_GRAPH_VERSION || "v26.0";

function metaError(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const error = (payload as { error?: { message?: string } }).error;
  return error?.message ?? null;
}

type IgWebhook = {
  object?: string;
  entry?: Array<{
    id?: string;
    messaging?: Array<{
      sender?: { id?: string };
      recipient?: { id?: string };
      timestamp?: number;
      message?: { mid?: string; text?: string; is_echo?: boolean };
    }>;
  }>;
};

export const instagramConnector: Connector = {
  platform: "instagram",

  async send({ credentials, conversationExternalId, text }) {
    const token = credentials.accessToken;
    const igAccountId = credentials.igAccountId;
    if (!token || !igAccountId) throw new Error("Instagram access token and account ID are required.");

    const response = await fetch(
      `https://graph.instagram.com/${graphVersion()}/${igAccountId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_type: "RESPONSE",
          recipient: { id: conversationExternalId },
          message: { text },
        }),
      },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(metaError(data) ?? `Instagram API returned ${response.status}`);
    return {
      externalId: (data as { message_id?: string }).message_id,
      status: "sent",
    };
  },

  parseWebhook(rawBody: string): IncomingMessage[] {
    let body: IgWebhook;
    try {
      body = JSON.parse(rawBody) as IgWebhook;
    } catch {
      return [];
    }
    if (body.object !== "instagram") return [];

    const results: IncomingMessage[] = [];
    for (const entry of body.entry ?? []) {
      for (const event of entry.messaging ?? []) {
        const mid = event.message?.mid;
        const text = event.message?.text;
        if (!mid || !text) continue;
        const otherParty = event.message?.is_echo ? event.recipient?.id : event.sender?.id;
        if (!otherParty) continue;
        results.push({
          platform: "instagram",
          accountHint: entry.id,
          externalConversationId: otherParty,
          title: `Instagram user ${otherParty.slice(-6)}`,
          externalMessageId: mid,
          text,
          createdAt: new Date(event.timestamp ?? Date.now()),
          direction: event.message?.is_echo ? "out" : "in",
        });
      }
    }
    return results;
  },
};
