import type { PlatformKey } from "@/lib/platforms";

export type AccountView = {
  id: string;
  platform: PlatformKey;
  label: string;
  status: string;
  lastError: string | null;
  conversationCount: number;
  createdAt: string;
};

export type ConversationView = {
  id: string;
  platform: PlatformKey;
  accountId: string;
  accountLabel: string;
  title: string;
  avatarUrl: string | null;
  unread: number;
  lastMessageAt: string;
  lastMessage: string;
};

export type MessageView = {
  id: string;
  direction: "in" | "out";
  text: string;
  status: string;
  createdAt: string;
};
