import { parseIncoming } from "@/lib/connectors";
import { decryptJson, metaSignatureValid, twilioSignatureValid } from "@/lib/crypto";
import { db } from "@/lib/db";
import { ingestMessages } from "@/lib/ingest";
import { isPlatform } from "@/lib/platforms";

function verifyTokenChallenge(request: Request): Response {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN || "unified-inbox-verify";

  if (mode === "subscribe" && token === expected && challenge) {
    return new Response(challenge, { headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Verification failed", { status: 403 });
}

type RouteParams = { params: Promise<{ platform: string }> };

export async function GET(request: Request, context: RouteParams) {
  const { platform } = await context.params;
  if (platform === "instagram" || platform === "whatsapp") return verifyTokenChallenge(request);
  return new Response("Method not allowed", { status: 405 });
}

export async function POST(request: Request, context: RouteParams) {
  const { platform } = await context.params;
  if (!isPlatform(platform)) {
    return Response.json({ error: "Unknown platform." }, { status: 404 });
  }

  const rawBody = await request.text();

  if ((platform === "instagram" || platform === "whatsapp") && process.env.META_APP_SECRET) {
    if (!metaSignatureValid(process.env.META_APP_SECRET, rawBody, request.headers.get("x-hub-signature-256"))) {
      return Response.json({ error: "Invalid signature." }, { status: 401 });
    }
  }

  if (platform === "sms" && process.env.TWILIO_VERIFY_SIGNATURE === "true") {
    const accounts = await db.account.findMany({ where: { platform: "sms" } });
    const params = Object.fromEntries(new URLSearchParams(rawBody).entries());
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    const proto = request.headers.get("x-forwarded-proto") ?? "http";
    const fullUrl = `${proto}://${host}${url.pathname}`;
    const signature = request.headers.get("x-twilio-signature");
    const valid = accounts.some((account) => {
      const credentials = decryptJson<Record<string, string>>(account.credentials);
      return credentials.authToken
        ? twilioSignatureValid(credentials.authToken, fullUrl, params, signature)
        : false;
    });
    if (!valid) return Response.json({ error: "Invalid signature." }, { status: 401 });
  }

  const messages = parseIncoming(platform, rawBody);
  const ingested = await ingestMessages(messages);
  return Response.json({ ok: true, received: messages.length, ingested });
}
