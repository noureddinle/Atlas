import type { ApiErrorCode } from "@software/contract";

/** The API answered with its documented `{ error: { code, message } }` envelope. */
export class ApiError extends Error {
  override readonly name = "ApiError";
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly operationId: string;
  /** Parsed `Retry-After`, when the browser can read it (CORS must expose the header). */
  readonly retryAfterMs: number | null;

  constructor(options: {
    status: number;
    code: ApiErrorCode;
    message: string;
    operationId: string;
    retryAfterMs: number | null;
  }) {
    super(options.message);
    this.status = options.status;
    this.code = options.code;
    this.operationId = options.operationId;
    this.retryAfterMs = options.retryAfterMs;
  }
}

/** The request never produced an HTTP response (offline, DNS, CORS rejection, TLS). */
export class NetworkError extends Error {
  override readonly name = "NetworkError";
  readonly operationId: string;

  constructor(operationId: string, options?: { cause: unknown }) {
    super("The API could not be reached.", options);
    this.operationId = operationId;
  }
}

export type AbortReason = "cancelled" | "session_ended";

/** The caller cancelled the request, or the session that issued it ended. */
export class RequestAbortedError extends Error {
  override readonly name = "RequestAbortedError";
  readonly operationId: string;
  readonly reason: AbortReason;

  constructor(operationId: string, reason: AbortReason) {
    super(reason === "session_ended" ? "The session ended." : "The request was cancelled.");
    this.operationId = operationId;
    this.reason = reason;
  }
}

export type ResponseValidationReason =
  | "unexpected_status"
  | "invalid_json"
  | "schema_mismatch"
  | "invalid_error_envelope";

export interface ResponseValidationIssue {
  readonly path: readonly PropertyKey[];
  readonly code: string;
}

/**
 * The response did not match the contract. Issues carry paths and codes only;
 * received values are never copied into the error.
 */
export class ResponseValidationError extends Error {
  override readonly name = "ResponseValidationError";
  readonly status: number;
  readonly operationId: string;
  readonly reason: ResponseValidationReason;
  readonly issues: readonly ResponseValidationIssue[];

  constructor(options: {
    status: number;
    operationId: string;
    reason: ResponseValidationReason;
    issues?: readonly ResponseValidationIssue[];
  }) {
    super(`The API response for ${options.operationId} did not match its contract.`);
    this.status = options.status;
    this.operationId = options.operationId;
    this.reason = options.reason;
    this.issues = options.issues ?? [];
  }
}

/**
 * The operation's scope is missing: no current session matching it, or no
 * selected merchant, mode or public resource. No request was sent.
 */
export class ScopeUnavailableError extends Error {
  override readonly name = "ScopeUnavailableError";

  constructor() {
    super("The session or resource this request needs is not available.");
  }
}

/** The public API base URL is missing or invalid. No request was sent. */
export class ApiConfigurationError extends Error {
  override readonly name = "ApiConfigurationError";
}

export type ApiRequestError =
  | ApiError
  | NetworkError
  | RequestAbortedError
  | ResponseValidationError
  | ScopeUnavailableError
  | ApiConfigurationError;

export function isApiRequestError(error: unknown): error is ApiRequestError {
  return (
    error instanceof ApiError ||
    error instanceof NetworkError ||
    error instanceof RequestAbortedError ||
    error instanceof ResponseValidationError ||
    error instanceof ScopeUnavailableError ||
    error instanceof ApiConfigurationError
  );
}

export function isApiError(error: unknown, code?: ApiErrorCode): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

/** 401: the credential was rejected. The session layer decides whether it expired. */
export function isUnauthorizedError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 401;
}

/** 403: authenticated, but the current role or membership does not allow the operation. */
export function isForbiddenError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 403;
}

export function isAbortError(error: unknown): error is RequestAbortedError {
  return error instanceof RequestAbortedError;
}

const transientApiStatuses = new Set([429, 500, 502, 503, 504]);
const transientProxyStatuses = new Set([502, 503, 504]);

/**
 * Failures worth retrying for idempotent reads. Cancellation, credentials,
 * permissions, validation, conflicts and contract mismatches are final.
 */
export function isTransientError(error: unknown): boolean {
  if (error instanceof NetworkError) return true;
  if (error instanceof ApiError) return transientApiStatuses.has(error.status);
  // Load balancers answer outages with non-API bodies; those are not contract defects.
  if (error instanceof ResponseValidationError) {
    return (
      (error.reason === "invalid_error_envelope" || error.reason === "invalid_json") &&
      transientProxyStatuses.has(error.status)
    );
  }
  return false;
}

export function retryAfterMs(error: unknown): number | null {
  return error instanceof ApiError ? error.retryAfterMs : null;
}

/** Parses `Retry-After` as delta-seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  return Math.max(0, date - now);
}
