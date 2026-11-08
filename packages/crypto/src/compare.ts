import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Per-process random key: comparing HMACs of both inputs makes the comparison
// constant-time even when the inputs have different lengths.
const COMPARE_KEY = randomBytes(32);

function isBytes(v: unknown): v is string | Uint8Array {
  return typeof v === "string" || v instanceof Uint8Array;
}

function mac(v: string | Uint8Array): Buffer {
  const h = createHmac("sha256", COMPARE_KEY);
  return typeof v === "string" ? h.update(v, "utf8").digest() : h.update(v).digest();
}

/**
 * Constant-time equality for secrets (tokens, signatures, hashes).
 * Never use `===` to compare secrets: it leaks timing information.
 * Returns false (never throws) when either side is missing or not a string/bytes,
 * still doing comparable work so "no such record" looks like "wrong secret".
 */
export function safeEqual(a: unknown, b: unknown): boolean {
  const valid = isBytes(a) && isBytes(b);
  const ha = mac(isBytes(a) ? a : "");
  const hb = mac(isBytes(b) ? b : "\0invalid");
  return timingSafeEqual(ha, hb) && valid;
}
