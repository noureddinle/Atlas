/**
 * A KeyProvider protects data-encryption keys (DEKs) with a key-encryption
 * key (KEK) it controls: a local key in development, AWS KMS in production.
 * The KEK itself never leaves the provider.
 */
export interface WrappedKey {
  /** Stable identifier of the KEK used, stored inside each ciphertext. */
  keyId: string;
  /** The DEK, encrypted by the KEK. */
  wrapped: Buffer;
}

export interface KeyProvider {
  /** Human-readable provider name, for diagnostics. */
  readonly name: string;

  /** KEK id that new encryptions must use. Older ids stay decryptable. */
  currentKeyId(): string;

  /** Encrypt (wrap) a DEK. `context` is bound as associated data. */
  wrapDataKey(dek: Buffer, context: string): Promise<WrappedKey>;

  /** Decrypt (unwrap) a DEK. Must fail if keyId, wrapped bytes or context differ. */
  unwrapDataKey(keyId: string, wrapped: Buffer, context: string): Promise<Buffer>;

  /** Releases connections the provider opened. Call once, at shutdown. */
  close?(): void;
}

/** Characters allowed in key ids (covers KMS key ARNs). No "|" or ".". */
export const KEY_ID_RE = /^[A-Za-z0-9_\-/:]{1,512}$/;
