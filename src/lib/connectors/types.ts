import type { PlatformKey } from "@/lib/platforms";

export type IncomingMessage = {
  platform: PlatformKey;
  /** Value used to find the right connected account (IG id, phone number id, ...). */
  accountHint?: string;
  externalConversationId: string;
  title: string;
  avatarUrl?: string;
  externalMessageId: string;
  text: string;
  createdAt: Date;
  direction: "in" | "out";
};

export type SendArgs = {
  credentials: Record<string, string>;
  conversationExternalId: string;
  text: string;
};

export type SendResult = {
  externalId?: string;
  status: string;
  note?: string;
};

export interface Connector {
  platform: PlatformKey;
  send(args: SendArgs): Promise<SendResult>;
  parseWebhook?(rawBody: string): IncomingMessage[];
  fetch?(credentials: Record<string, string>): Promise<IncomingMessage[]>;
}
