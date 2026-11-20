import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { decodeKey } from "../encoding.js";
import { CryptoError } from "../errors.js";
import { KEY_ID_RE, type KeyProvider, type WrappedKey } from "./types.js";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export interface LocalKeyProviderOptions {
  /** Keyring: key id → 32-byte key (Buffer or base64/base64url string). */
  keys: Record<string, Buffer | string>;
  /** Id of the key used for new encryptions. Must exist in `keys`. */
  currentKeyId: string;
  /**
   * Local keys live in process memory and config, unlike KMS keys, so they
   * are OPT-IN: allowed only when NODE_ENV is "development" or "test", when
   * CRYPTO_ALLOW_LOCAL_KEYS=1 is set, or when this flag is true.
   * (Containers often leave NODE_ENV unset, so "not production" is not enough.)
   */
  allowOutsideDev?: boolean;
}

function localKeysAllowed(explicit: boolean | undefined): boolean {
  if (explicit) return true;
  if (process.env.CRYPTO_ALLOW_LOCAL_KEYS === "1") return true;
  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

/**
 * Development / test key provider. Wraps DEKs with AES-256-GCM using a
 * local keyring. Use GcpKmsKeyProvider in production.
 */
export class LocalKeyProvider implements KeyProvider {
  readonly name = "local";
  readonly #keys: Map<string, Buffer>;
  readonly #currentKeyId: string;

  constructor(options: LocalKeyProviderOptions) {
    if (!localKeysAllowed(options.allowOutsideDev)) {
      throw new CryptoError(
        "CONFIG_ERROR",
        "LocalKeyProvider is only allowed in development/test (NODE_ENV) or with CRYPTO_ALLOW_LOCAL_KEYS=1; use GcpKmsKeyProvider in production",
      );
    }
    this.#keys = new Map();
    for (const [id, value] of Object.entries(options.keys)) {
      if (!KEY_ID_RE.test(id)) throw new CryptoError("CONFIG_ERROR", `invalid key id "${id}"`);
      const key =
        typeof value === "string" ? decodeKey(value, KEY_BYTES, `key "${id}"`) : Buffer.from(value);
      if (key.length !== KEY_BYTES)
        throw new CryptoError("CONFIG_ERROR", `key "${id}" must be ${KEY_BYTES} bytes`);
      this.#keys.set(id, key);
    }
    if (!this.#keys.has(options.currentKeyId)) {
      throw new CryptoError(
        "CONFIG_ERROR",
        `currentKeyId "${options.currentKeyId}" is not in the keyring`,
      );
    }
    this.#currentKeyId = options.currentKeyId;
  }

  /**
   * Build from env vars:
   *   CRYPTO_LOCAL_KEYS="k2026a:<base64>,k2025b:<base64>"
   *   CRYPTO_LOCAL_CURRENT_KEY_ID="k2026a"
   */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): LocalKeyProvider {
    const raw = env.CRYPTO_LOCAL_KEYS;
    const current = env.CRYPTO_LOCAL_CURRENT_KEY_ID;
    if (!raw || !current) {
      throw new CryptoError(
        "CONFIG_ERROR",
        "CRYPTO_LOCAL_KEYS and CRYPTO_LOCAL_CURRENT_KEY_ID are required",
      );
    }
    const keys: Record<string, string> = {};
    for (const entry of raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      const idx = entry.indexOf(":");
      if (idx <= 0)
        throw new CryptoError("CONFIG_ERROR", "CRYPTO_LOCAL_KEYS entries must be <id>:<base64key>");
      keys[entry.slice(0, idx)] = entry.slice(idx + 1);
    }
    return new LocalKeyProvider({ keys, currentKeyId: current });
  }

  /** Generate a new random 32-byte key, base64-encoded, for your keyring. */
  static generateKey(): string {
    return randomBytes(KEY_BYTES).toString("base64");
  }

  currentKeyId(): string {
    return this.#currentKeyId;
  }

  async wrapDataKey(dek: Buffer, context: string): Promise<WrappedKey> {
    const keyId = this.#currentKeyId;
    const kek = this.#keys.get(keyId) as Buffer;
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", kek, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(aad(keyId, context));
    const ct = Buffer.concat([cipher.update(dek), cipher.final()]);
    return { keyId, wrapped: Buffer.concat([iv, ct, cipher.getAuthTag()]) };
  }

  async unwrapDataKey(keyId: string, wrapped: Buffer, context: string): Promise<Buffer> {
    const kek = this.#keys.get(keyId);
    if (!kek) throw new CryptoError("UNKNOWN_KEY", `key "${keyId}" is not in the keyring`);
    if (wrapped.length <= IV_BYTES + TAG_BYTES) {
      throw new CryptoError("INVALID_FORMAT", "wrapped key is too short");
    }
    const iv = wrapped.subarray(0, IV_BYTES);
    const tag = wrapped.subarray(wrapped.length - TAG_BYTES);
    const ct = wrapped.subarray(IV_BYTES, wrapped.length - TAG_BYTES);
    try {
      const decipher = createDecipheriv("aes-256-gcm", kek, iv, { authTagLength: TAG_BYTES });
      decipher.setAAD(aad(keyId, context));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ct), decipher.final()]);
    } catch (cause) {
      throw new CryptoError("DECRYPTION_FAILED", "could not unwrap data key", { cause });
    }
  }
}

function aad(keyId: string, context: string): Buffer {
  return Buffer.from(`kek|v1|${keyId}|${context}`, "utf8");
}
