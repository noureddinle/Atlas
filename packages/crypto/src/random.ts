import { randomBytes as nodeRandomBytes, randomInt } from "node:crypto";
import { toBase64Url } from "./encoding.js";
import { assertInput } from "./errors.js";

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Cryptographically secure random bytes (CSPRNG). */
export function randomBytes(size: number): Buffer {
  assertInput(
    Number.isInteger(size) && size > 0 && size <= 1024,
    "size must be an integer between 1 and 1024",
  );
  return nodeRandomBytes(size);
}

/** URL-safe random token. 32 bytes = 256 bits of entropy. */
export function randomToken(bytes = 32): string {
  return toBase64Url(randomBytes(bytes));
}

/**
 * Unbiased base62 string (rejection sampling, no modulo bias).
 * Each char carries ~5.95 bits; length 22 ≈ 131 bits.
 */
export function randomBase62(length: number): string {
  assertInput(
    Number.isInteger(length) && length > 0 && length <= 256,
    "length must be between 1 and 256",
  );
  let out = "";
  while (out.length < length) {
    const buf = nodeRandomBytes(length * 2);
    for (const byte of buf) {
      // 248 = 62 * 4: accept only bytes below it to keep the distribution uniform.
      if (byte < 248) {
        out += BASE62[byte % 62];
        if (out.length === length) break;
      }
    }
  }
  return out;
}

const PREFIX_RE = /^[a-z][a-z0-9]{0,15}$/;

/**
 * Public, readable, non-guessable identifiers: `pay_4f9K...`, `cs_...`, `plink_...`.
 * Not a database primary key requirement — use alongside UUIDs if you like.
 */
export function generateId(prefix: string, length = 22): string {
  assertInput(
    typeof prefix === "string" && PREFIX_RE.test(prefix),
    "prefix must be lowercase letters/digits, starting with a letter, max 16 chars",
  );
  return `${prefix}_${randomBase62(length)}`;
}

/** Numeric one-time code (e.g. 6 digits), uniform, for OTP flows. */
export function generateNumericCode(digits = 6): string {
  assertInput(
    Number.isInteger(digits) && digits >= 4 && digits <= 10,
    "digits must be between 4 and 10",
  );
  let code = "";
  for (let i = 0; i < digits; i++) code += String(randomInt(0, 10));
  return code;
}
