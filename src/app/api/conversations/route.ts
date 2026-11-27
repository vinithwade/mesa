import { db } from "@/lib/db";
import { isPlatform } from "@/lib/platforms";
import type { ConversationView } from "@/lib/types";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const platform = params.get("platform") ?? "";
  const unreadOnly = params.get("unread") === "true";

  const conversations = await db.conversation.findMany({
    where: {
      ...(isPlatform(platform) ? { account: { platform } } : {}),
      ...(unreadOnly ? { unread: { gt: 0 } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q } },
              { messages: { some: { text: { contains: q } } } },
            ],
          }
        : {}),
    },
    orderBy: { lastMessageAt: "desc" },
    include: {
      account: { select: { platform: true, label: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  const result: ConversationView[] = conversations.map((conversation) => ({
    id: conversation.id,
    platform: conversation.account.platform as ConversationView["platform"],
    accountId: conversation.accountId,
    accountLabel: conversation.account.label,
    title: conversation.title,
    avatarUrl: conversation.avatarUrl,
    unread: conversation.unread,
    lastMessageAt: conversation.lastMessageAt.toISOString(),
    lastMessage: conversation.messages[0]?.text ?? "No messages yet",
  }));

  return Response.json({ conversations: result });
}
