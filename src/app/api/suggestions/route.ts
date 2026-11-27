import { generateReply } from "@/lib/ai";
import { db } from "@/lib/db";
import { loadStyle } from "@/lib/learning";
import { isPlatform } from "@/lib/platforms";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { conversationId?: string };
  if (!body.conversationId) {
    return Response.json({ error: "A conversation is required." }, { status: 400 });
  }

  const conversation = await db.conversation.findUnique({
    where: { id: body.conversationId },
    include: {
      account: true,
      messages: { orderBy: { createdAt: "desc" }, take: 14 },
    },
  });
  if (!conversation) return Response.json({ error: "Conversation not found." }, { status: 404 });
  if (!isPlatform(conversation.account.platform)) {
    return Response.json({ error: "Unsupported platform." }, { status: 400 });
  }

  const style = await loadStyle(conversation.accountId, conversation.id);

  try {
    const generated = await generateReply({
      title: conversation.title,
      platform: conversation.account.platform,
      thread: [...conversation.messages].reverse().map((message) => ({
        direction: message.direction as "in" | "out",
        text: message.text,
      })),
      styleExamples: style.examples,
      previousLanguage: style.language,
      previousTone: style.tone,
    });

    await db.suggestion.updateMany({
      where: { conversationId: conversation.id, status: "pending" },
      data: { status: "dismissed" },
    });
    const suggestion = await db.suggestion.create({
      data: {
        conversationId: conversation.id,
        text: generated.reply,
        language: generated.language,
        tone: generated.tone,
      },
    });
    return Response.json({
      suggestion: {
        id: suggestion.id,
        text: suggestion.text,
        language: suggestion.language,
        tone: suggestion.tone,
      },
      learnedFrom: style.examples.length,
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Could not generate a suggestion." },
      { status: 503 },
    );
  }
}
