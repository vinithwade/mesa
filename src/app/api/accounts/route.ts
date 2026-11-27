import { encryptJson } from "@/lib/crypto";
import { db } from "@/lib/db";
import { configuredOAuthProviders } from "@/lib/oauth";
import { isPlatform } from "@/lib/platforms";
import type { AccountView } from "@/lib/types";
import { validateCredentials } from "@/lib/validation";

function toView(account: {
  id: string;
  platform: string;
  label: string;
  status: string;
  lastError: string | null;
  createdAt: Date;
  _count: { conversations: number };
}): AccountView {
  return {
    id: account.id,
    platform: account.platform as AccountView["platform"],
    label: account.label,
    status: account.status,
    lastError: account.lastError,
    conversationCount: account._count.conversations,
    createdAt: account.createdAt.toISOString(),
  };
}

export async function GET() {
  const accounts = await db.account.findMany({
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { conversations: true } } },
  });
  return Response.json({ accounts: accounts.map(toView), oauthProviders: configuredOAuthProviders() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    platform?: string;
    label?: string;
    credentials?: Record<string, string>;
  };

  if (!body.platform || !isPlatform(body.platform)) {
    return Response.json({ error: "Unknown platform." }, { status: 400 });
  }

  const credentials = Object.fromEntries(
    Object.entries(body.credentials ?? {}).filter(
      ([, value]) => typeof value === "string" && value.trim(),
    ),
  );

  let validated;
  try {
    validated = await validateCredentials(body.platform, credentials);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not verify these credentials.";
    return Response.json({ error: message }, { status: 400 });
  }

  const label = body.label?.trim() || validated.label;
  const account = await db.account.upsert({
    where: { platform_label: { platform: body.platform, label } },
    create: {
      platform: body.platform,
      label,
      credentials: encryptJson(validated.credentials),
      status: "connected",
      lastError: null,
    },
    update: {
      credentials: encryptJson(validated.credentials),
      status: "connected",
      lastError: null,
    },
    include: { _count: { select: { conversations: true } } },
  });

  return Response.json({ account: toView(account) });
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Account id is required." }, { status: 400 });
  await db.account.delete({ where: { id } }).catch(() => null);
  return Response.json({ ok: true });
}
