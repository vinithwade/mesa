import type { Connector } from "./types";

export const linkedinConnector: Connector = {
  platform: "linkedin",

  async send({ credentials, conversationExternalId, text }) {
    const token = credentials.accessToken;
    if (!token) throw new Error("LinkedIn access token is required.");

    const recipient = conversationExternalId.startsWith("urn:")
      ? conversationExternalId
      : `urn:li:member:${conversationExternalId}`;

    const response = await fetch("https://api.linkedin.com/v2/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Restli-Protocol-Version": "2.0.0",
      },
      body: JSON.stringify({
        subject: "New message",
        body: text,
        recipients: [recipient],
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        response.status === 403
          ? "LinkedIn rejected the request (403). The Messages API requires approved partner access."
          : detail || `LinkedIn API returned ${response.status}`,
      );
    }
    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return { externalId: data.id, status: "sent" };
  },
};
