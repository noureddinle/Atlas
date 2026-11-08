/**
 * Every failure in this package is a CryptoError with a stable code.
 * Messages never contain plaintext, keys or ciphertext — safe to log.
 */
export type CryptoErrorCode =
  | "INVALID_INPUT"
  | "INVALID_FORMAT"
  | "UNSUPPORTED_VERSION"
  | "UNKNOWN_KEY"
  | "DECRYPTION_FAILED"
  | "KEY_PROVIDER_ERROR"
  | "CONFIG_ERROR";

export class CryptoError extends Error {
  readonly code: CryptoErrorCode;

  constructor(code: CryptoErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = "CryptoError";
    this.code = code;
  }
}

export function assertInput(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CryptoError("INVALID_INPUT", message);
}
