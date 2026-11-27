import { db } from "@/lib/db";
import type { MessageView } from "@/lib/types";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteParams) {
  const { id } = await context.params;
  const conversation = await db.conversation.findUnique({
    where: { id },
    include: {
      account: { select: { platform: true, label: true } },
      messages: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!conversation) return Response.json({ error: "Conversation not found." }, { status: 404 });

  const messages: MessageView[] = conversation.messages.map((message) => ({
    id: message.id,
    direction: message.direction as MessageView["direction"],
    text: message.text,
    status: message.status,
    createdAt: message.createdAt.toISOString(),
  }));

  return Response.json({
    conversation: {
      id: conversation.id,
      title: conversation.title,
      platform: conversation.account.platform,
      accountLabel: conversation.account.label,
      unread: conversation.unread,
      messages,
    },
  });
}

export async function PATCH(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { read?: boolean };
  if (body.read) {
    await db.conversation.update({ where: { id }, data: { unread: 0 } }).catch(() => null);
  }
  return Response.json({ ok: true });
}
