import {
  DecryptCommand,
  type DecryptCommandOutput,
  EncryptCommand,
  type EncryptCommandOutput,
  IncorrectKeyException,
  InvalidCiphertextException,
  KMSClient,
} from "@aws-sdk/client-kms";
import { CryptoError } from "../errors.js";
import type { KeyProvider, WrappedKey } from "./types.js";

const DATA_KEY_BYTES = 32;
/** The largest ciphertext blob KMS returns. */
const MAX_WRAPPED_BYTES = 6144;
/** A key ARN in the aws partition. Group 1 is the region the client must call. */
const KEY_ARN_RE =
  /^arn:aws:kms:([a-z]{2}(?:-[a-z]+)+-\d):\d{12}:key\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export interface AwsKmsKeyProviderOptions {
  keyArn: string;
  client?: Pick<KMSClient, "send">;
}

export class AwsKmsKeyProvider implements KeyProvider {
  readonly name = "aws-kms";
  readonly #keyArn: string;
  readonly #client: Pick<KMSClient, "send">;
  readonly #ownedClient: KMSClient | undefined;

  constructor({ keyArn, client }: AwsKmsKeyProviderOptions) {
    const region = KEY_ARN_RE.exec(keyArn)?.[1];
    if (region === undefined) {
      throw new CryptoError("CONFIG_ERROR", "Invalid AWS KMS key ARN");
    }

    this.#keyArn = keyArn;

    if (client) {
      this.#client = client;
      this.#ownedClient = undefined;
    } else {
      // A hung call fails instead of holding a request; the SDK retries it.
      const owned = new KMSClient({
        region,
        requestHandler: {
          connectionTimeout: 3_000,
          requestTimeout: 10_000,
          throwOnRequestTimeout: true,
        },
      });
      this.#client = owned;
      this.#ownedClient = owned;
    }
  }

  currentKeyId(): string {
    return this.#keyArn;
  }

  async wrapDataKey(dek: Buffer, context: string): Promise<WrappedKey> {
    if (dek.length !== DATA_KEY_BYTES) {
      throw new CryptoError("INVALID_INPUT", `data key must be ${DATA_KEY_BYTES} bytes`);
    }

    let result: EncryptCommandOutput;
    try {
      result = await this.#client.send(
        new EncryptCommand({
          KeyId: this.#keyArn,
          Plaintext: dek,
          EncryptionContext: { context },
        }),
      );
    } catch (cause) {
      throw new CryptoError("KEY_PROVIDER_ERROR", "AWS KMS encrypt failed", { cause });
    }

    const wrapped = result.CiphertextBlob;
    if (
      result.KeyId !== this.#keyArn ||
      wrapped === undefined ||
      wrapped.length === 0 ||
      wrapped.length > MAX_WRAPPED_BYTES
    ) {
      throw new CryptoError("KEY_PROVIDER_ERROR", "Invalid AWS KMS encrypt response");
    }

    return { keyId: this.#keyArn, wrapped: Buffer.from(wrapped) };
  }

  async unwrapDataKey(keyId: string, wrapped: Buffer, context: string): Promise<Buffer> {
    // Never let a stored ciphertext point KMS at another key.
    if (keyId !== this.#keyArn) {
      throw new CryptoError("UNKNOWN_KEY", "ciphertext references a KMS key that is not allowed");
    }
    if (wrapped.length === 0 || wrapped.length > MAX_WRAPPED_BYTES) {
      throw new CryptoError("INVALID_FORMAT", "wrapped key has an invalid length");
    }

    let result: DecryptCommandOutput;
    try {
      result = await this.#client.send(
        new DecryptCommand({
          KeyId: this.#keyArn,
          CiphertextBlob: wrapped,
          EncryptionContext: { context },
        }),
      );
    } catch (cause) {
      if (cause instanceof InvalidCiphertextException || cause instanceof IncorrectKeyException) {
        throw new CryptoError(
          "DECRYPTION_FAILED",
          "AWS KMS rejected the wrapped key or its context",
          {
            cause,
          },
        );
      }
      throw new CryptoError("KEY_PROVIDER_ERROR", "AWS KMS decrypt failed", { cause });
    }

    const plaintext = result.Plaintext;
    try {
      if (result.KeyId !== this.#keyArn || plaintext?.length !== DATA_KEY_BYTES) {
        throw new CryptoError("KEY_PROVIDER_ERROR", "Invalid AWS KMS decrypt response");
      }
      return Buffer.from(plaintext);
    } finally {
      plaintext?.fill(0);
    }
  }

  /** Releases the connections of the client this provider created. */
  close(): void {
    this.#ownedClient?.destroy();
  }
}
