import { crc32c } from "../crc32c.js";
import { CryptoError } from "../errors.js";
import { KEY_ID_RE, type KeyProvider, type WrappedKey } from "./types.js";

/** int64 as returned by Google clients: number, string or Long-like object. */
type Int64Like = number | string | { toString(): string };

/**
 * Minimal shape of the Google Cloud KMS client we use. The real
 * `KeyManagementServiceClient` from `@google-cloud/kms` satisfies it.
 */
export interface KmsClientLike {
  encrypt(request: {
    name: string;
    plaintext: Buffer;
    additionalAuthenticatedData?: Buffer;
    plaintextCrc32c?: { value: number };
    additionalAuthenticatedDataCrc32c?: { value: number };
  }): Promise<
    readonly [
      {
        ciphertext?: Uint8Array | string | null;
        ciphertextCrc32c?: { value?: Int64Like | null } | null;
        verifiedPlaintextCrc32c?: boolean | null;
        verifiedAdditionalAuthenticatedDataCrc32c?: boolean | null;
      },
      ...unknown[],
    ]
  >;
  decrypt(request: {
    name: string;
    ciphertext: Buffer;
    additionalAuthenticatedData?: Buffer;
    ciphertextCrc32c?: { value: number };
    additionalAuthenticatedDataCrc32c?: { value: number };
  }): Promise<
    readonly [
      {
        plaintext?: Uint8Array | string | null;
        plaintextCrc32c?: { value?: Int64Like | null } | null;
      },
      ...unknown[],
    ]
  >;
}

export interface GcpKmsKeyProviderOptions {
  /**
   * Full CryptoKey resource name used for new encryptions:
   * projects/<p>/locations/<l>/keyRings/<r>/cryptoKeys/<k>
   * KMS picks the primary key version; rotation happens inside KMS.
   */
  keyName: string;
  /**
   * Older CryptoKey names that may still appear in stored ciphertexts
   * (only needed if you move to a different CryptoKey, not for version rotation).
   */
  legacyKeyNames?: string[];
  /** Inject a client (tests, custom auth). Defaults to a lazily created KMS client. */
  client?: KmsClientLike;
}

const KEY_NAME_RE = /^projects\/[^/]+\/locations\/[^/]+\/keyRings\/[^/]+\/cryptoKeys\/[^/]+$/;

// gRPC status codes that mean "the request itself (ciphertext / AAD) is bad".
const GRPC_INVALID_ARGUMENT = 3;

/**
 * Production key provider: DEKs are wrapped by Google Cloud KMS, so the
 * key-encryption key never exists outside KMS. Each wrap/unwrap is an
 * IAM-checked, audited KMS call; FieldEncryptor caches DEKs to limit calls.
 * All calls carry CRC32C checksums, verified end to end.
 *
 * Errors:
 *   DECRYPTION_FAILED   → KMS rejected the ciphertext/AAD (data or context is wrong)
 *   KEY_PROVIDER_ERROR  → outage, timeout, quota, permission… (retry / alert, do NOT treat data as corrupt)
 */
export class GcpKmsKeyProvider implements KeyProvider {
  readonly name = "gcp-kms";
  readonly #keyName: string;
  readonly #allowed: Set<string>;
  #client: KmsClientLike | undefined;

  constructor(options: GcpKmsKeyProviderOptions) {
    for (const name of [options.keyName, ...(options.legacyKeyNames ?? [])]) {
      if (typeof name !== "string" || !KEY_NAME_RE.test(name) || !KEY_ID_RE.test(name)) {
        throw new CryptoError("CONFIG_ERROR", `invalid KMS CryptoKey name "${String(name)}"`);
      }
    }
    this.#keyName = options.keyName;
    this.#allowed = new Set([options.keyName, ...(options.legacyKeyNames ?? [])]);
    this.#client = options.client;
  }

  currentKeyId(): string {
    return this.#keyName;
  }

  async wrapDataKey(dek: Buffer, context: string): Promise<WrappedKey> {
    const client = await this.#getClient();
    const aad = Buffer.from(context, "utf8");
    let res: Awaited<ReturnType<KmsClientLike["encrypt"]>>[0];
    try {
      [res] = await client.encrypt({
        name: this.#keyName,
        plaintext: dek,
        additionalAuthenticatedData: aad,
        plaintextCrc32c: { value: crc32c(dek) },
        additionalAuthenticatedDataCrc32c: { value: crc32c(aad) },
      });
    } catch (cause) {
      throw new CryptoError("KEY_PROVIDER_ERROR", "KMS encrypt failed", { cause });
    }
    if (!res.ciphertext) throw new CryptoError("KEY_PROVIDER_ERROR", "empty ciphertext from KMS");
    const wrapped = toBuf(res.ciphertext);
    if (!res.verifiedPlaintextCrc32c || !res.verifiedAdditionalAuthenticatedDataCrc32c) {
      throw new CryptoError("KEY_PROVIDER_ERROR", "KMS did not verify request integrity (CRC32C)");
    }
    if (!crcMatches(res.ciphertextCrc32c?.value, wrapped)) {
      throw new CryptoError(
        "KEY_PROVIDER_ERROR",
        "KMS response corrupted in transit (CRC32C mismatch)",
      );
    }
    return { keyId: this.#keyName, wrapped };
  }

  async unwrapDataKey(keyId: string, wrapped: Buffer, context: string): Promise<Buffer> {
    // Never let a stored ciphertext point us at an arbitrary key.
    if (!this.#allowed.has(keyId)) {
      throw new CryptoError("UNKNOWN_KEY", "ciphertext references a KMS key that is not allowed");
    }
    const client = await this.#getClient();
    const aad = Buffer.from(context, "utf8");
    let res: Awaited<ReturnType<KmsClientLike["decrypt"]>>[0];
    try {
      [res] = await client.decrypt({
        name: keyId,
        ciphertext: wrapped,
        additionalAuthenticatedData: aad,
        ciphertextCrc32c: { value: crc32c(wrapped) },
        additionalAuthenticatedDataCrc32c: { value: crc32c(aad) },
      });
    } catch (cause) {
      const code = (cause as { code?: unknown } | null)?.code;
      if (code === GRPC_INVALID_ARGUMENT) {
        throw new CryptoError("DECRYPTION_FAILED", "KMS rejected the wrapped key or its context", {
          cause,
        });
      }
      throw new CryptoError(
        "KEY_PROVIDER_ERROR",
        "KMS decrypt failed (unavailable, permission or quota)",
        { cause },
      );
    }
    if (!res.plaintext) throw new CryptoError("KEY_PROVIDER_ERROR", "empty plaintext from KMS");
    const plaintext = toBuf(res.plaintext);
    if (!crcMatches(res.plaintextCrc32c?.value, plaintext)) {
      throw new CryptoError(
        "KEY_PROVIDER_ERROR",
        "KMS response corrupted in transit (CRC32C mismatch)",
      );
    }
    return plaintext;
  }

  async #getClient(): Promise<KmsClientLike> {
    if (this.#client) return this.#client;
    try {
      // Optional peer dependency, loaded only when this provider is used.
      const specifier = "@google-cloud/kms";
      const mod = (await import(specifier)) as {
        KeyManagementServiceClient: new () => KmsClientLike;
      };
      this.#client = new mod.KeyManagementServiceClient();
      return this.#client;
    } catch (cause) {
      throw new CryptoError("CONFIG_ERROR", "install @google-cloud/kms to use GcpKmsKeyProvider", {
        cause,
      });
    }
  }
}

function crcMatches(value: Int64Like | null | undefined, data: Uint8Array): boolean {
  if (value === null || value === undefined) return false;
  return Number(String(value)) === crc32c(data);
}

function toBuf(v: Uint8Array | string): Buffer {
  return typeof v === "string" ? Buffer.from(v, "base64") : Buffer.from(v);
}
