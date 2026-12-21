import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { fromBase64Url, toBase64Url, toBuffer } from "./encoding.js";
import { assertInput, CryptoError } from "./errors.js";
import { KEY_ID_RE, type KeyProvider } from "./keys/types.js";

/**
 * Envelope encryption for sensitive fields (RIBs, payment provider credentials,
 * webhook secrets…).
 *
 *   plaintext ──AES-256-GCM(DEK)──▶ ciphertext
 *   DEK       ──KeyProvider(KEK)──▶ wrapped DEK   (KMS in production)
 *
 * Stored format (one string, safe for a TEXT column):
 *   v1.<keyId>.<wrappedDek>.<iv>.<ciphertext>.<tag>     (all parts canonical base64url)
 *
 * Bound as associated data: version, keyId, context and the record binding
 * (`aad`), so a ciphertext copied into another field, row or context fails
 * to decrypt.
 */

const VERSION = "v1";
const DEK_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_PLAINTEXT_BYTES = 1024 * 1024;
const CONTEXT_RE = /^[a-z][a-z0-9_:-]{0,63}$/;
/** Hard cap on encryptions per DEK: far below the 2^32 limit for random 96-bit GCM IVs. */
const MAX_USES_CAP = 2 ** 31;
const MAX_TTL_MS = 24 * 60 * 60 * 1000;

// Preserve the authenticated context of existing encrypted provider credentials.
export const paymentProviderCredentialsContext = "acquirer_credentials";

export interface EncryptOptions {
  /** Field purpose, such as "rib", paymentProviderCredentialsContext or "webhook_secret". */
  context: string;
  /**
   * Binding to the record, e.g. `bank_account:<id>`. The same value must be
   * given to decrypt, which stops ciphertexts being swapped between rows.
   * Required by default (see `requireAad`).
   */
  aad?: string;
}

export interface DataKeyCacheOptions {
  /** How long a DEK is reused for new encryptions. Default 5 minutes, max 24 h. */
  ttlMs?: number;
  /** Max encryptions per cached DEK. Default 100,000, max 2^31. */
  maxUses?: number;
  /** Max unwrapped DEKs kept for decryption. Default 1,000, max 100,000. */
  maxDecryptEntries?: number;
}

export interface FieldEncryptorOptions {
  keyProvider: KeyProvider;
  /** DEK caching to limit KMS calls. `false` = a fresh DEK for every value. */
  dataKeyCache?: DataKeyCacheOptions | false;
  /**
   * Require a non-empty `aad` (record binding) on every call. Default true:
   * without it, an attacker with DB write access could copy one merchant's
   * encrypted RIB onto another merchant's row.
   */
  requireAad?: boolean;
}

export interface CiphertextInfo {
  version: string;
  keyId: string;
}

interface CacheEntry {
  dek: Buffer;
  wrapped: Buffer;
  keyId: string;
  expiresAt: number;
  uses: number;
  generation: number;
}

/** A per-call private copy of a DEK. Zeroed by its caller after use. */
interface DataKeyLease {
  dek: Buffer;
  wrapped: Buffer;
  keyId: string;
}

export class FieldEncryptor {
  readonly #provider: KeyProvider;
  readonly #cacheEnabled: boolean;
  readonly #ttlMs: number;
  readonly #maxUses: number;
  readonly #maxDecryptEntries: number;
  readonly #requireAad: boolean;
  readonly #encryptCache = new Map<string, CacheEntry>();
  readonly #decryptCache = new Map<string, Buffer>();
  readonly #pending = new Map<string, Promise<CacheEntry>>();
  #generation = 0;

  constructor(options: FieldEncryptorOptions) {
    this.#provider = options.keyProvider;
    this.#requireAad = options.requireAad ?? true;
    const cache = options.dataKeyCache === false ? undefined : (options.dataKeyCache ?? {});
    this.#cacheEnabled = cache !== undefined;
    this.#ttlMs = cache?.ttlMs ?? 5 * 60_000;
    this.#maxUses = cache?.maxUses ?? 100_000;
    this.#maxDecryptEntries = cache?.maxDecryptEntries ?? 1_000;
    assertInput(
      Number.isSafeInteger(this.#ttlMs) && this.#ttlMs > 0 && this.#ttlMs <= MAX_TTL_MS,
      "ttlMs must be an integer between 1 and 86,400,000",
    );
    assertInput(
      Number.isSafeInteger(this.#maxUses) && this.#maxUses > 0 && this.#maxUses <= MAX_USES_CAP,
      "maxUses must be an integer between 1 and 2^31",
    );
    assertInput(
      Number.isSafeInteger(this.#maxDecryptEntries) &&
        this.#maxDecryptEntries > 0 &&
        this.#maxDecryptEntries <= 100_000,
      "maxDecryptEntries must be an integer between 1 and 100,000",
    );
  }

  async encrypt(plaintext: string | Uint8Array, options: EncryptOptions): Promise<string> {
    this.#validateOptions(options);
    const data = toBuffer(plaintext);
    assertInput(data.length <= MAX_PLAINTEXT_BYTES, "plaintext is larger than 1 MiB");

    const lease = await this.#leaseDataKey(options.context);
    try {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv("aes-256-gcm", lease.dek, iv, { authTagLength: TAG_BYTES });
      cipher.setAAD(dataAad(lease.keyId, options));
      const ct = Buffer.concat([cipher.update(data), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [
        VERSION,
        toBase64Url(Buffer.from(lease.keyId, "utf8")),
        toBase64Url(lease.wrapped),
        toBase64Url(iv),
        toBase64Url(ct),
        toBase64Url(tag),
      ].join(".");
    } finally {
      lease.dek.fill(0);
    }
  }

  async decrypt(ciphertext: string, options: EncryptOptions): Promise<Buffer> {
    this.#validateOptions(options);
    const parts = parse(ciphertext);
    const dek = await this.#unwrap(parts.keyId, parts.wrapped, options.context);
    try {
      const decipher = createDecipheriv("aes-256-gcm", dek, parts.iv, { authTagLength: TAG_BYTES });
      decipher.setAAD(dataAad(parts.keyId, options));
      decipher.setAuthTag(parts.tag);
      return Buffer.concat([decipher.update(parts.ct), decipher.final()]);
    } catch (cause) {
      throw new CryptoError(
        "DECRYPTION_FAILED",
        "authentication failed (tampered data, wrong context/aad, or wrong key)",
        { cause },
      );
    } finally {
      dek.fill(0);
    }
  }

  async decryptString(ciphertext: string, options: EncryptOptions): Promise<string> {
    return (await this.decrypt(ciphertext, options)).toString("utf8");
  }

  /** Read the version and key id without decrypting. */
  inspect(ciphertext: string): CiphertextInfo {
    const { keyId } = parse(ciphertext);
    return { version: VERSION, keyId };
  }

  /** True when the value was encrypted under an older key (for rotation jobs). */
  needsReEncryption(ciphertext: string): boolean {
    return this.inspect(ciphertext).keyId !== this.#provider.currentKeyId();
  }

  /** Decrypt and encrypt again under the current key. */
  async reEncrypt(ciphertext: string, options: EncryptOptions): Promise<string> {
    const plaintext = await this.decrypt(ciphertext, options);
    try {
      return await this.encrypt(plaintext, options);
    } finally {
      plaintext.fill(0);
    }
  }

  /**
   * Forget cached DEKs (after a key rotation, or on shutdown). Safe while
   * operations are in flight: callers always work on private copies, and
   * results of key wraps started before the clear are not cached.
   */
  clearCache(): void {
    this.#generation++;
    for (const entry of this.#encryptCache.values()) entry.dek.fill(0);
    for (const dek of this.#decryptCache.values()) dek.fill(0);
    this.#encryptCache.clear();
    this.#decryptCache.clear();
    this.#pending.clear();
  }

  async #leaseDataKey(context: string): Promise<DataKeyLease> {
    if (!this.#cacheEnabled) {
      const fresh = await this.#newDataKey(context);
      return { dek: fresh.dek, wrapped: fresh.wrapped, keyId: fresh.keyId };
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const cached = this.#encryptCache.get(context);
      if (cached && this.#usable(cached)) return this.#take(cached);
      if (cached) {
        cached.dek.fill(0);
        this.#encryptCache.delete(context);
      }

      // One wrap per context even under concurrent load.
      let pending = this.#pending.get(context);
      if (!pending) {
        const generation = this.#generation;
        pending = this.#newDataKey(context).then((entry) => {
          if (this.#generation === generation) this.#encryptCache.set(context, entry);
          else entry.dek.fill(0);
          return entry;
        });
        const p = pending;
        p.finally(() => {
          if (this.#pending.get(context) === p) this.#pending.delete(context);
        }).catch(() => undefined);
        this.#pending.set(context, pending);
      }
      const entry = await pending;
      // Re-check after awaiting: limits and the current key may have changed.
      if (this.#encryptCache.get(context) === entry && this.#usable(entry))
        return this.#take(entry);
    }
    // Extremely contended or constantly rotating: fall back to a private DEK.
    const fresh = await this.#newDataKey(context);
    return { dek: fresh.dek, wrapped: fresh.wrapped, keyId: fresh.keyId };
  }

  #usable(entry: CacheEntry): boolean {
    return (
      entry.generation === this.#generation &&
      entry.expiresAt > Date.now() &&
      entry.uses < this.#maxUses &&
      entry.keyId === this.#provider.currentKeyId()
    );
  }

  /** Synchronous: count the use and hand out a private copy of the key. */
  #take(entry: CacheEntry): DataKeyLease {
    entry.uses++;
    return { dek: Buffer.from(entry.dek), wrapped: entry.wrapped, keyId: entry.keyId };
  }

  async #newDataKey(context: string): Promise<CacheEntry> {
    const generation = this.#generation;
    const dek = randomBytes(DEK_BYTES);
    try {
      const { keyId, wrapped } = await this.#provider.wrapDataKey(dek, context);
      if (typeof keyId !== "string" || !KEY_ID_RE.test(keyId)) {
        throw new CryptoError("KEY_PROVIDER_ERROR", "provider returned an invalid key id");
      }
      return { dek, wrapped, keyId, expiresAt: Date.now() + this.#ttlMs, uses: 0, generation };
    } catch (error) {
      dek.fill(0);
      throw error;
    }
  }

  /** Returns a private copy of the unwrapped DEK; the caller zeroes it. */
  async #unwrap(keyId: string, wrapped: Buffer, context: string): Promise<Buffer> {
    const cacheKey = this.#cacheEnabled
      ? createHash("sha256")
          .update(keyId)
          .update("\0")
          .update(context)
          .update("\0")
          .update(wrapped)
          .digest("hex")
      : undefined;

    if (cacheKey) {
      const hit = this.#decryptCache.get(cacheKey);
      if (hit) {
        this.#decryptCache.delete(cacheKey); // refresh LRU position
        this.#decryptCache.set(cacheKey, hit);
        return Buffer.from(hit);
      }
    }

    const generation = this.#generation;
    const dek = await this.#provider.unwrapDataKey(keyId, wrapped, context);
    if (dek.length !== DEK_BYTES) {
      dek.fill(0);
      throw new CryptoError("DECRYPTION_FAILED", "unwrapped data key has the wrong size");
    }

    if (cacheKey && generation === this.#generation) {
      // Cached entries are never handed out directly, so eviction never
      // touches a key that an in-flight operation is using.
      this.#decryptCache.get(cacheKey)?.fill(0);
      this.#decryptCache.set(cacheKey, Buffer.from(dek));
      if (this.#decryptCache.size > this.#maxDecryptEntries) {
        const oldest = this.#decryptCache.keys().next().value as string;
        this.#decryptCache.get(oldest)?.fill(0);
        this.#decryptCache.delete(oldest);
      }
    }
    return dek;
  }

  #validateOptions(options: EncryptOptions): void {
    assertInput(
      options !== null &&
        typeof options === "object" &&
        typeof options.context === "string" &&
        CONTEXT_RE.test(options.context),
      "context must be a string matching /^[a-z][a-z0-9_:-]{0,63}$/",
    );
    if (options.aad !== undefined) {
      assertInput(
        typeof options.aad === "string" && options.aad.length <= 256,
        "aad must be a string of at most 256 chars",
      );
    }
    if (this.#requireAad) {
      assertInput(
        typeof options.aad === "string" && options.aad.length > 0,
        "aad (record binding, e.g. 'bank_account:<id>') is required; pass requireAad: false to opt out",
      );
    }
  }
}

interface Parsed {
  keyId: string;
  wrapped: Buffer;
  iv: Buffer;
  ct: Buffer;
  tag: Buffer;
}

function parse(ciphertext: string): Parsed {
  assertInput(
    typeof ciphertext === "string" && ciphertext.length > 0,
    "ciphertext must be a non-empty string",
  );
  const parts = ciphertext.split(".");
  if (parts[0] !== VERSION) {
    throw new CryptoError(
      parts.length === 6 ? "UNSUPPORTED_VERSION" : "INVALID_FORMAT",
      "unsupported or malformed ciphertext",
    );
  }
  if (parts.length !== 6) throw new CryptoError("INVALID_FORMAT", "malformed ciphertext");
  const [, keyIdB64, wrappedB64, ivB64, ctB64, tagB64] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];

  const keyId = fromBase64Url(keyIdB64, "keyId").toString("utf8");
  if (!KEY_ID_RE.test(keyId))
    throw new CryptoError("INVALID_FORMAT", "invalid key id in ciphertext");
  const wrapped = fromBase64Url(wrappedB64, "wrapped key");
  const iv = fromBase64Url(ivB64, "iv");
  const ct = fromBase64Url(ctB64, "ciphertext");
  const tag = fromBase64Url(tagB64, "tag");

  if (wrapped.length === 0) throw new CryptoError("INVALID_FORMAT", "missing wrapped key");
  if (iv.length !== IV_BYTES) throw new CryptoError("INVALID_FORMAT", "invalid iv length");
  if (tag.length !== TAG_BYTES) throw new CryptoError("INVALID_FORMAT", "invalid tag length");
  return { keyId, wrapped, iv, ct, tag };
}

function dataAad(keyId: string, options: EncryptOptions): Buffer {
  // keyId and context cannot contain "|" (validated). Presence of aad is encoded
  // explicitly so "no aad" and "empty aad" are different bindings; aad comes last.
  const binding = options.aad === undefined ? "0|" : `1|${options.aad}`;
  return Buffer.from(`${VERSION}|${keyId}|${options.context}|${binding}`, "utf8");
}
