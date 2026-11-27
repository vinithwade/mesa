import type { Connector, IncomingMessage } from "./types";

const graphVersion = () => process.env.META_GRAPH_VERSION || "v26.0";

function metaError(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const error = (payload as { error?: { message?: string } }).error;
  return error?.message ?? null;
}

type WhatsAppWebhook = {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<{
          id?: string;
          from?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
        }>;
      };
    }>;
  }>;
};

export const whatsappConnector: Connector = {
  platform: "whatsapp",

  async send({ credentials, conversationExternalId, text }) {
    const token = credentials.accessToken;
    const phoneNumberId = credentials.phoneNumberId;
    if (!token || !phoneNumberId) throw new Error("WhatsApp access token and phone number ID are required.");

    const response = await fetch(
      `https://graph.facebook.com/${graphVersion()}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: conversationExternalId,
          type: "text",
          text: { body: text },
        }),
      },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(metaError(data) ?? `WhatsApp API returned ${response.status}`);
    return {
      externalId: (data as { messages?: Array<{ id?: string }> }).messages?.[0]?.id,
      status: "sent",
    };
  },

  parseWebhook(rawBody: string): IncomingMessage[] {
    let body: WhatsAppWebhook;
    try {
      body = JSON.parse(rawBody) as WhatsAppWebhook;
    } catch {
      return [];
    }
    if (body.object !== "whatsapp_business_account") return [];

    const results: IncomingMessage[] = [];
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value?.messages) continue;
        for (const message of value.messages) {
          if (message.type !== "text" || !message.text?.body || !message.from || !message.id) continue;
          const contact = value.contacts?.find((item) => item.wa_id === message.from);
          results.push({
            platform: "whatsapp",
            accountHint: value.metadata?.phone_number_id,
            externalConversationId: message.from,
            title: contact?.profile?.name ?? message.from,
            externalMessageId: message.id,
            text: message.text.body,
            createdAt: new Date(Number(message.timestamp ?? Date.now() / 1000) * 1000),
            direction: "in",
          });
        }
      }
    }
    return results;
  },
};
