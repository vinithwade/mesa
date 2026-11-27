import { getConnector } from "@/lib/connectors";
import { decryptJson } from "@/lib/crypto";
import { db } from "@/lib/db";
import { ingestMessages } from "@/lib/ingest";
import { isPlatform } from "@/lib/platforms";

export async function POST() {
  const accounts = await db.account.findMany({ orderBy: { createdAt: "asc" } });
  let ingested = 0;
  const errors: string[] = [];
  let synced = 0;

  for (const account of accounts) {
    if (!isPlatform(account.platform)) continue;
    const connector = getConnector(account.platform);
    const credentials = decryptJson<Record<string, string>>(account.credentials);
    if (!connector?.fetch || !Object.keys(credentials).length) continue;

    try {
      ingested += await ingestMessages(await connector.fetch(credentials));
      await db.account.update({
        where: { id: account.id },
        data: { status: "connected", lastError: null, updatedAt: new Date() },
      });
      synced += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sync failed";
      errors.push(`${account.label}: ${message}`);
      await db.account.update({
        where: { id: account.id },
        data: { status: "error", lastError: message },
      }).catch(() => null);
    }
  }

  return Response.json({ ok: errors.length === 0, ingested, synced, errors });
}
