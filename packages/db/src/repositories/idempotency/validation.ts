import { normalizeLedgerScope } from "../ledger/validation.js";
import { assertPrintableKey, assertSha256Hex } from "../shared/validation.js";
import type { BeginIdempotentRequestInput, IdempotencyScope, IdempotentRequest } from "./types.js";

export const DEFAULT_IDEMPOTENCY_LOCK_TIMEOUT_SECONDS = 60;
export const DEFAULT_IDEMPOTENCY_RETENTION_SECONDS = 24 * 60 * 60;
export const MAX_IDEMPOTENT_RESPONSE_BYTES = 256 * 1024;
const methods = ["POST", "PUT", "PATCH", "DELETE"] as const;
/** 4xx answers that mean "try again", never cached: timeout, conflict, too early, rate limited. */
export const TRANSIENT_CLIENT_ERRORS: readonly number[] = [408, 409, 425, 429];

// The table's primary key is (merchant_id, key) with no mode column, so the
// mode is part of the stored key: a test key can never replay a live response.
export function storageKey(scope: IdempotencyScope, key: string): string {
  assertPrintableKey(key, "Idempotency key");
  return `http:${scope.mode}:${key}`;
}

export function clientKey(stored: string): { mode: IdempotencyScope["mode"]; key: string } {
  const match = /^http:(test|live):(.+)$/.exec(stored);
  if (!match?.[1] || !match[2]) throw new RangeError("Unrecognized stored idempotency key");
  return { mode: match[1] as IdempotencyScope["mode"], key: match[2] };
}

export function prepareRequest(input: IdempotentRequest) {
  const scope = normalizeLedgerScope(input);
  assertSha256Hex(input.request_hash, "Request hash");
  return {
    ...scope,
    key: storageKey(scope, input.idempotency_key),
    request_hash: input.request_hash,
  };
}

export function prepareBegin(input: BeginIdempotentRequestInput) {
  const base = prepareRequest(input);
  if (!methods.includes(input.request_method)) {
    throw new RangeError("Idempotency applies to POST, PUT, PATCH and DELETE only");
  }
  if (
    typeof input.request_path !== "string" ||
    !/^\/[!-~]{0,511}$/.test(input.request_path) ||
    input.request_path.includes("?")
  ) {
    throw new RangeError("Request path must start with '/' and contain no query string");
  }
  const lockTimeout = input.lock_timeout_seconds ?? DEFAULT_IDEMPOTENCY_LOCK_TIMEOUT_SECONDS;
  if (!Number.isInteger(lockTimeout) || lockTimeout < 5 || lockTimeout > 3600) {
    throw new RangeError("Idempotency lock timeout must be between 5 and 3600 seconds");
  }
  const retention = input.retention_seconds ?? DEFAULT_IDEMPOTENCY_RETENTION_SECONDS;
  if (!Number.isInteger(retention) || retention < 3600 || retention > 30 * 24 * 3600) {
    throw new RangeError("Idempotency retention must be between 1 hour and 30 days");
  }
  if (retention <= lockTimeout) throw new RangeError("Retention must exceed the lock timeout");
  return {
    ...base,
    request_method: input.request_method,
    request_path: input.request_path,
    lockTimeout,
    retention,
  };
}
