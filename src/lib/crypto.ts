import "server-only";

import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const KEY_PATH = path.join(process.cwd(), ".data", "master.key");

function masterKey(): Buffer {
  if (existsSync(KEY_PATH)) {
    return Buffer.from(readFileSync(KEY_PATH, "utf8").trim(), "base64");
  }
  const key = randomBytes(32);
  mkdirSync(path.dirname(KEY_PATH), { recursive: true });
  writeFileSync(KEY_PATH, key.toString("base64"), { mode: 0o600 });
  return key;
}

export function encryptJson(value: Record<string, string>): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptJson<T extends Record<string, string>>(payload: string): T {
  if (!payload.startsWith("v1:")) return {} as T;
  const [, ivPart, tagPart, dataPart] = payload.split(":");
  const decipher = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(ivPart, "base64"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8")) as T;
}

export function safeEqualHex(a: string, b: string): boolean {
  try {
    const left = Buffer.from(a.replace(/^sha256=/, ""), "hex");
    const right = Buffer.from(b.replace(/^sha256=/, ""), "hex");
    return left.length === right.length && timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function metaSignatureValid(secret: string, rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(`sha256=${expected}`, signature);
}

export function twilioSignatureValid(
  token: string,
  url: string,
  params: Record<string, string>,
  signature: string | null,
): boolean {
  if (!signature) return false;
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}${params[key] ?? ""}`)
    .join("");
  const expected = createHmac("sha1", token).update(url + sorted).digest("base64");
  return safeEqual(expected, signature);
}
