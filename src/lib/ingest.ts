import { db } from "@/lib/db";
import { decryptJson } from "@/lib/crypto";
import type { PlatformKey } from "@/lib/platforms";
import type { IncomingMessage } from "@/lib/connectors/types";

const HINT_FIELD: Partial<Record<PlatformKey, string>> = {
  instagram: "igAccountId",
  whatsapp: "phoneNumberId",
  sms: "fromNumber",
  x: "displayName",
};

async function resolveAccount(message: IncomingMessage) {
  const accounts = await db.account.findMany({ where: { platform: message.platform } });
  const field = HINT_FIELD[message.platform];
  if (message.accountHint && field) {
    const match = accounts.find((account) => {
      const credentials = decryptJson<Record<string, string>>(account.credentials);
      return credentials[field] === message.accountHint;
    });
    if (match) return match;
  }
  if (accounts[0]) return accounts[0];

  return db.account.create({
    data: {
      platform: message.platform,
      label: `Incoming ${message.platform}`,
      status: "error",
      lastError: "Message received, but no account is configured for this platform.",
    },
  });
}

export async function ingestMessages(messages: IncomingMessage[]): Promise<number> {
  let ingested = 0;

  for (const message of messages) {
    const account = await resolveAccount(message);
    const conversation = await db.conversation.upsert({
      where: {
        accountId_externalId: {
          accountId: account.id,
          externalId: message.externalConversationId,
        },
      },
      create: {
        accountId: account.id,
        externalId: message.externalConversationId,
        title: message.title,
        avatarUrl: message.avatarUrl,
        lastMessageAt: message.createdAt,
      },
      update: {
        lastMessageAt: message.createdAt,
        ...(message.title ? { title: message.title } : {}),
      },
    });

    const existing = await db.message.findFirst({
      where: { conversationId: conversation.id, externalId: message.externalMessageId },
    });
    if (existing) continue;

    await db.message.create({
      data: {
        conversationId: conversation.id,
        externalId: message.externalMessageId,
        direction: message.direction,
        text: message.text,
        status: "delivered",
        createdAt: message.createdAt,
      },
    });
    if (message.direction === "in") {
      await db.conversation.update({
        where: { id: conversation.id },
        data: { unread: { increment: 1 } },
      });
    }
    ingested += 1;
  }

  return ingested;
}
