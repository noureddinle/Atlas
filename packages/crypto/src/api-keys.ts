import { createHmac } from "node:crypto";
import { safeEqual } from "./compare.js";
import { decodeKey } from "./encoding.js";
import { assertInput } from "./errors.js";
import { randomBase62 } from "./random.js";

/**
 * API keys look like:  sk_live_8fK2…  /  pk_test_Zq91…
 *
 * - Shown to the merchant ONCE at creation, never stored in clear.
 * - Stored as HMAC-SHA256(pepper, key): a database leak alone cannot be
 *   used to authenticate, and the pepper lives in Secret Manager.
 * - `prefix` is the first 16 characters (e.g. "sk_live_8fK2p9Qx"), safe to store and display.
 * - The distinctive format lets secret scanners (GitHub etc.) spot leaks.
 */

export type ApiKeyType = "sk" | "pk";
export type ApiKeyMode = "test" | "live";

const SECRET_LENGTH = 32; // base62 chars ≈ 190 bits
const KEY_RE = /^(sk|pk)_(test|live)_([0-9A-Za-z]{32})$/;

export interface GeneratedApiKey {
  /** Full key: return it to the user once, then forget it. */
  key: string;
  /** First 16 characters, safe to store and display, e.g. "sk_live_8fK2p9Qx". */
  prefix: string;
  /** Store this in api_keys.key_hash. */
  hash: string;
  type: ApiKeyType;
  mode: ApiKeyMode;
}

export interface ParsedApiKey {
  type: ApiKeyType;
  mode: ApiKeyMode;
  prefix: string;
}

export class ApiKeyHasher {
  readonly #pepper: Buffer;

  /** `pepper`: 32-byte secret (Buffer or base64), loaded from Secret Manager. */
  constructor(pepper: Buffer | string) {
    this.#pepper =
      typeof pepper === "string" ? decodeKey(pepper, 32, "API key pepper") : Buffer.from(pepper);
    assertInput(this.#pepper.length === 32, "API key pepper must be 32 bytes");
  }

  generate(type: ApiKeyType, mode: ApiKeyMode): GeneratedApiKey {
    assertInput(type === "sk" || type === "pk", "type must be 'sk' or 'pk'");
    assertInput(mode === "test" || mode === "live", "mode must be 'test' or 'live'");
    const key = `${type}_${mode}_${randomBase62(SECRET_LENGTH)}`;
    return { key, prefix: prefixOf(key), hash: this.hash(key), type, mode };
  }

  hash(key: string): string {
    return createHmac("sha256", this.#pepper).update(key, "utf8").digest("hex");
  }

  /** Constant-time check of a presented key against a stored hash. */
  verify(key: string, storedHash: string): boolean {
    if (!parseApiKey(key)) {
      // still spend comparable time on malformed input
      safeEqual(this.hash("invalid"), storedHash);
      return false;
    }
    return safeEqual(this.hash(key), storedHash);
  }
}

/** Cheap format check before any database lookup. Returns null if malformed. */
export function parseApiKey(key: string): ParsedApiKey | null {
  if (typeof key !== "string" || key.length > 64) return null;
  const m = KEY_RE.exec(key);
  if (!m) return null;
  return { type: m[1] as ApiKeyType, mode: m[2] as ApiKeyMode, prefix: prefixOf(key) };
}

function prefixOf(key: string): string {
  return key.slice(0, 16);
}
