import "server-only";

export type GeneratedReply = {
  reply: string;
  language: string;
  tone: string;
};

export type ReplyContext = {
  title: string;
  platform: string;
  thread: Array<{ direction: "in" | "out"; text: string }>;
  styleExamples: string[];
  previousLanguage?: string | null;
  previousTone?: string | null;
};

export function isAiConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY?.trim());
}

const SYSTEM_PROMPT = `You are a writing assistant that drafts chat replies for a user.
Study the user's own previous messages and mirror their language, tone, level of formality, capitalization, emoji use and typical length.
Reply to the latest incoming message. Never invent facts, promises or actions. Do not add a signature or explain yourself.
Return ONLY a JSON object with exactly these keys: "reply" (the suggested message), "language" (the language of the reply) and "tone" (a short description of the tone you matched).`;

function extractJson(content: string): Record<string, unknown> {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("The AI returned an unexpected format.");
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  }
}

export async function generateReply(context: ReplyContext): Promise<GeneratedReply> {
  const apiKey = process.env.AI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "AI is not configured. Add AI_API_KEY (and optionally AI_BASE_URL / AI_MODEL) to .env, then restart the app.",
    );
  }

  const baseUrl = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.AI_MODEL || "gpt-4o-mini";

  const thread = context.thread
    .map((message) => `${message.direction === "out" ? "You" : context.title}: ${message.text}`)
    .join("\n");
  const examples = context.styleExamples.length
    ? context.styleExamples.map((example) => `- ${example}`).join("\n")
    : "(no previous replies yet — use a friendly, neutral tone)";

  const userPrompt = [
    `Network: ${context.platform}`,
    `Conversation with: ${context.title}`,
    "",
    "Recent conversation:",
    thread || "(no messages yet)",
    "",
    "The user's own previous replies (use these to learn their style):",
    examples,
    "",
    context.previousLanguage ? `Previously detected language: ${context.previousLanguage}` : "",
    context.previousTone ? `Previously detected tone: ${context.previousTone}` : "",
    "",
    "Write the user's next reply now.",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.7,
      max_tokens: 400,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`AI request failed (${response.status}): ${detail.slice(0, 300)}`);
  }

  const payload = (await response.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("The AI returned an empty response.");

  const parsed = extractJson(content);
  const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
  if (!reply) throw new Error("The AI did not produce a reply.");

  return {
    reply,
    language: typeof parsed.language === "string" ? parsed.language : "unknown",
    tone: typeof parsed.tone === "string" ? parsed.tone : "neutral",
  };
}
