import type { PlatformKey } from "@/lib/platforms";
import { instagramConnector } from "./instagram";
import { linkedinConnector } from "./linkedin";
import { smsConnector } from "./sms";
import type { Connector, IncomingMessage, SendArgs, SendResult } from "./types";
import { whatsappConnector } from "./whatsapp";
import { xConnector } from "./x";

export const CONNECTORS: Record<PlatformKey, Connector> = {
  instagram: instagramConnector,
  whatsapp: whatsappConnector,
  x: xConnector,
  linkedin: linkedinConnector,
  sms: smsConnector,
};

export function getConnector(platform: string): Connector | null {
  return platform in CONNECTORS ? CONNECTORS[platform as PlatformKey] : null;
}

export async function sendMessage(args: SendArgs & { platform: PlatformKey }): Promise<SendResult> {
  return getConnector(args.platform)!.send(args);
}

export function parseIncoming(platform: PlatformKey, rawBody: string): IncomingMessage[] {
  return getConnector(platform)?.parseWebhook?.(rawBody) ?? [];
}
