import { sendMessage } from "@/lib/connectors";
import { decryptJson } from "@/lib/crypto";
import { db } from "@/lib/db";
import { learnFromReply } from "@/lib/learning";
import { isPlatform } from "@/lib/platforms";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    conversationId?: string;
    text?: string;
    suggestionId?: string;
  };
  const text = body.text?.trim();
  if (!body.conversationId || !text) {
    return Response.json({ error: "A conversation and a message are required." }, { status: 400 });
  }

  const conversation = await db.conversation.findUnique({
    where: { id: body.conversationId },
    include: { account: true },
  });
  if (!conversation) return Response.json({ error: "Conversation not found." }, { status: 404 });
  if (!isPlatform(conversation.account.platform)) {
    return Response.json({ error: "Unsupported platform." }, { status: 400 });
  }

  const credentials = decryptJson<Record<string, string>>(conversation.account.credentials);

  try {
    const result = await sendMessage({
      platform: conversation.account.platform as Parameters<typeof sendMessage>[0]["platform"],
      credentials,
      conversationExternalId: conversation.externalId,
      text,
    });

    await db.message.create({
      data: {
        conversationId: conversation.id,
        externalId: result.externalId,
        direction: "out",
        text,
        status: result.status,
      },
    });
    await db.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date() },
    });
    await learnFromReply({
      accountId: conversation.accountId,
      conversationId: conversation.id,
      text,
      suggestionId: body.suggestionId,
    });

    return Response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not send the message.";
    await db.account.update({
      where: { id: conversation.accountId },
      data: { status: "error", lastError: message },
    }).catch(() => null);
    return Response.json({ error: message }, { status: 502 });
  }
}
