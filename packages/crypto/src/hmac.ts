import { createHash, createHmac, hkdfSync } from "node:crypto";
import { toBuffer } from "./encoding.js";
import { assertInput } from "./errors.js";

export type DigestEncoding = "hex" | "base64url";

export function sha256(data: string | Uint8Array, encoding: DigestEncoding = "hex"): string {
  return createHash("sha256").update(toBuffer(data)).digest(encoding);
}

export function hmacSha256(
  key: string | Uint8Array,
  data: string | Uint8Array,
  encoding: DigestEncoding = "hex",
): string {
  return createHmac("sha256", toBuffer(key)).update(toBuffer(data)).digest(encoding);
}

export function hmacSha256Raw(key: string | Uint8Array, data: string | Uint8Array): Buffer {
  return createHmac("sha256", toBuffer(key)).update(toBuffer(data)).digest();
}

/**
 * Derive independent sub-keys from one master secret (HKDF-SHA256, RFC 5869),
 * so one leaked purpose-key never exposes another.
 */
export function deriveKey(
  master: Uint8Array,
  info: string,
  length = 32,
  salt: Uint8Array = Buffer.alloc(0),
): Buffer {
  assertInput(master.length >= 32, "master key must be at least 32 bytes");
  assertInput(info.length > 0 && info.length <= 256, "info must be 1-256 chars");
  return Buffer.from(hkdfSync("sha256", master, salt, Buffer.from(info, "utf8"), length));
}
