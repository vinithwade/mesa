import type { Connector, IncomingMessage } from "./types";

const API = "https://api.x.com/2";

type DmEvent = {
  id?: string;
  event_type?: string;
  text?: string;
  created_at?: string;
  sender_id?: string;
  dm_conversation_id?: string;
};

export const xConnector: Connector = {
  platform: "x",

  async send({ credentials, conversationExternalId, text }) {
    const token = credentials.accessToken;
    if (!token) throw new Error("X user access token is required.");

    const id = conversationExternalId;
    const url = id.startsWith("usr_")
      ? `${API}/dm_conversations/with/${id}/messages`
      : `${API}/dm_conversations/${id}/messages`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      data?: { dm_event_id?: string; dm_conversation_id?: string };
      errors?: Array<{ title?: string; detail?: string }>;
    };
    if (!response.ok) {
      throw new Error(data.errors?.[0]?.detail ?? data.errors?.[0]?.title ?? `X API returned ${response.status}`);
    }
    return { externalId: data.data?.dm_event_id, status: "sent" };
  },

  async fetch(credentials): Promise<IncomingMessage[]> {
    const token = credentials.accessToken;
    if (!token) return [];

    const params = new URLSearchParams({
      max_results: "50",
      "dm_event.fields": "id,event_type,text,created_at,sender_id,dm_conversation_id",
    });
    const response = await fetch(`${API}/dm_events?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) return [];
    const data = (await response.json().catch(() => ({ data: [] }))) as { data?: DmEvent[] };

    return (data.data ?? [])
      .filter((event) => event.event_type === "MessageCreate" && event.id && event.text)
      .map((event) => ({
        platform: "x" as const,
        accountHint: credentials.displayName,
        externalConversationId: event.dm_conversation_id ?? event.sender_id ?? "unknown",
        title: event.sender_id === credentials.userId ? "You" : `X user ${event.sender_id?.slice(-6) ?? ""}`,
        externalMessageId: event.id!,
        text: event.text!,
        createdAt: new Date(event.created_at ?? Date.now()),
        direction: event.sender_id && event.sender_id === credentials.userId ? ("out" as const) : ("in" as const),
      }));
  },
};
