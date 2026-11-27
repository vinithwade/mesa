import "server-only";

import { db } from "@/lib/db";

const MAX_EXAMPLES = 30;
const conversationKey = (id: string) => `conversation:${id}`;
const accountKey = (id: string) => `account:${id}`;

function parseExamples(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

export async function loadStyle(accountId: string, conversationId: string) {
  const profiles = await db.styleProfile.findMany({
    where: { scopeKey: { in: [conversationKey(conversationId), accountKey(accountId)] } },
  });
  const conversationProfile = profiles.find((profile) => profile.scopeKey === conversationKey(conversationId));
  const accountProfile = profiles.find((profile) => profile.scopeKey === accountKey(accountId));

  const [conversationReplies, accountReplies] = await Promise.all([
    db.message.findMany({
      where: { conversationId, direction: "out" },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { text: true },
    }),
    db.message.findMany({
      where: { conversation: { accountId }, direction: "out", NOT: { conversationId } },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { text: true },
    }),
  ]);

  const examples = unique([
    ...parseExamples(conversationProfile?.examples).slice(-8),
    ...parseExamples(accountProfile?.examples).slice(-12),
    ...conversationReplies.map((message) => message.text),
    ...accountReplies.map((message) => message.text),
  ]).slice(-24);

  return {
    examples,
    language: conversationProfile?.language ?? accountProfile?.language ?? null,
    tone: conversationProfile?.tone ?? accountProfile?.tone ?? null,
  };
}

export async function learnFromReply({
  accountId,
  conversationId,
  text,
  suggestionId,
}: {
  accountId: string;
  conversationId: string;
  text: string;
  suggestionId?: string;
}) {
  let suggested: { id: string; text: string; language: string | null; tone: string | null } | null = null;
  if (suggestionId) {
    suggested = await db.suggestion.findUnique({ where: { id: suggestionId } });
  }
  const accepted = Boolean(suggested && suggested.text.trim() === text.trim());
  const edited = Boolean(suggested && !accepted);

  if (suggested) {
    await db.suggestion.update({
      where: { id: suggested.id },
      data: { status: accepted ? "used" : "edited" },
    });
  }

  for (const scopeKey of [conversationKey(conversationId), accountKey(accountId)]) {
    const profile = await db.styleProfile.findUnique({ where: { scopeKey } });
    const examples = unique([...parseExamples(profile?.examples), text]).slice(-MAX_EXAMPLES);
    await db.styleProfile.upsert({
      where: { scopeKey },
      create: {
        scopeKey,
        examples: JSON.stringify(examples),
        language: suggested?.language ?? null,
        tone: suggested?.tone ?? null,
        accepted: accepted ? 1 : 0,
        edited: edited ? 1 : 0,
      },
      update: {
        examples: JSON.stringify(examples),
        language: profile?.language ?? suggested?.language ?? null,
        tone: profile?.tone ?? suggested?.tone ?? null,
        accepted: accepted ? { increment: 1 } : undefined,
        edited: edited ? { increment: 1 } : undefined,
      },
    });
  }
}

export async function rejectSuggestion(id: string) {
  const suggestion = await db.suggestion.findUnique({ where: { id } });
  if (!suggestion) return;
  await db.suggestion.update({ where: { id }, data: { status: "dismissed" } });
  const conversation = await db.conversation.findUnique({
    where: { id: suggestion.conversationId },
    select: { accountId: true },
  });
  if (!conversation) return;

  for (const scopeKey of [conversationKey(suggestion.conversationId), accountKey(conversation.accountId)]) {
    await db.styleProfile.upsert({
      where: { scopeKey },
      create: { scopeKey, rejected: 1 },
      update: { rejected: { increment: 1 } },
    });
  }
}
