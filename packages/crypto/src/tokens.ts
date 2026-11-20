import { createHmac } from "node:crypto";
import { safeEqual } from "./compare.js";
import { decodeKey } from "./encoding.js";
import { assertInput } from "./errors.js";
import { sha256 } from "./hmac.js";
import { generateNumericCode, randomToken } from "./random.js";

/**
 * High-entropy secret tokens (checkout session tokens, email-verification
 * links, password resets). Only the SHA-256 hash is stored; with 256 bits of
 * entropy a plain hash is enough (nothing to brute-force).
 */
export interface SecretToken {
  /** Give this to the user (URL, email). */
  token: string;
  /** Store this. */
  hash: string;
}

export function createSecretToken(prefix?: string): SecretToken {
  if (prefix !== undefined) {
    assertInput(
      typeof prefix === "string" && /^[a-z]{1,12}$/.test(prefix),
      "prefix must be 1-12 lowercase letters",
    );
  }
  const token = prefix ? `${prefix}_${randomToken(32)}` : randomToken(32);
  return { token, hash: hashSecretToken(token) };
}

export function hashSecretToken(token: string): string {
  assertInput(
    typeof token === "string" && token.length > 0 && token.length <= 256,
    "invalid token",
  );
  return sha256(token);
}

export function verifySecretToken(token: string, storedHash: string): boolean {
  if (typeof token !== "string" || token.length === 0 || token.length > 256) return false;
  return safeEqual(hashSecretToken(token), storedHash);
}

/**
 * One-time passwords (e.g. 6 digits by SMS/WhatsApp for payout confirmation).
 * Low entropy, so hashes are keyed with a server pepper and bound to a
 * purpose + subject: a stolen DB row cannot be brute-forced offline.
 * Always pair with short expiry (≤ 10 min) and attempt limits (≤ 5) in your app.
 */
export class OtpService {
  readonly #pepper: Buffer;

  constructor(pepper: Buffer | string) {
    this.#pepper =
      typeof pepper === "string" ? decodeKey(pepper, 32, "OTP pepper") : Buffer.from(pepper);
    assertInput(this.#pepper.length === 32, "OTP pepper must be 32 bytes");
  }

  /** `purpose` e.g. "payout_confirm"; `subject` e.g. the merchant or payout id. */
  create(purpose: string, subject: string, digits = 6): { code: string; hash: string } {
    const code = generateNumericCode(digits);
    return { code, hash: this.#hash(purpose, subject, code) };
  }

  verify(purpose: string, subject: string, code: string, storedHash: string): boolean {
    if (typeof code !== "string" || !/^\d{4,10}$/.test(code)) return false;
    return safeEqual(this.#hash(purpose, subject, code), storedHash);
  }

  #hash(purpose: string, subject: string, code: string): string {
    assertInput(
      typeof purpose === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(purpose),
      "invalid purpose",
    );
    assertInput(
      typeof subject === "string" && subject.length > 0 && subject.length <= 128,
      "invalid subject",
    );
    return createHmac("sha256", this.#pepper)
      .update(`otp|${purpose}|${subject}|${code}`, "utf8")
      .digest("hex");
  }
}
