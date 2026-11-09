export type InfraErrorCode =
  | "invalid_argument"
  | "invalid_state"
  | "unknown_job"
  | "job_payload_invalid"
  | "shutdown_in_progress"
  | "timeout"
  | "codec_error"
  | "backend_unavailable";

/** Errors raised by this package. `code` is stable; messages are for humans. */
export class InfraError extends Error {
  readonly code: InfraErrorCode;

  constructor(code: InfraErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "InfraError";
    this.code = code;
  }
}

/**
 * Throw from a job handler when retrying cannot help: the payload refers to
 * something that no longer exists, a business rule rejects it, and so on.
 * The job goes straight to the queue's dead-letter queue instead of burning
 * its retries. Every other error is treated as transient and retried.
 */
export class PermanentJobError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PermanentJobError";
  }
}

export function isPermanentJobError(error: unknown): error is PermanentJobError {
  return error instanceof PermanentJobError;
}

export function assertArgument(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new InfraError("invalid_argument", message);
  }
}

export function assertPositiveInteger(value: number, name: string): void {
  assertArgument(Number.isSafeInteger(value) && value > 0, `${name} must be a positive integer`);
}

export function assertNonNegativeInteger(value: number, name: string): void {
  assertArgument(
    Number.isSafeInteger(value) && value >= 0,
    `${name} must be a non-negative integer`,
  );
}
