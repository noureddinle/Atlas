import { IdempotencyKeySchema } from "@software/contract";
import {
  type BeginIdempotentRequestResult,
  beginIdempotentRequest,
  completeIdempotentRequest,
  type DatabaseTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import { decryptIdempotencyResponse, encryptIdempotencyResponse } from "./encryption.js";
import { createRequestHash } from "./hash.js";
import type { IdempotencyOptions, IdempotencyPayload } from "./types.js";

type Options<T extends IdempotencyPayload> = Omit<IdempotencyOptions<T>, "execute">;

export function prepareIdempotency<T extends IdempotencyPayload>(options: Options<T>) {
  const key = IdempotencyKeySchema.safeParse(options.key);
  if (!key.success) throw new AppError("validation_error", "A valid Idempotency-Key is required.");
  if (
    !Number.isInteger(options.responseCode) ||
    options.responseCode < 200 ||
    options.responseCode > 299
  ) {
    throw new RangeError("The idempotent success status must be between 200 and 299");
  }
  const request = {
    ...options.scope,
    idempotency_key: key.data,
    request_hash: createRequestHash(options),
    request_method: options.method,
    request_path: options.path,
  };
  return { request, binding: { ...request, response_code: options.responseCode } };
}

type Prepared = ReturnType<typeof prepareIdempotency>;

export async function claimIdempotency(
  trx: DatabaseTransaction,
  prepared: Prepared,
): Promise<Extract<BeginIdempotentRequestResult, { state: "started" | "replay" }>> {
  const claim = await beginIdempotentRequest(trx, prepared.request);
  if (claim.state === "mismatch") {
    throw new AppError("idempotency_conflict", "Idempotency-Key was used for a different request.");
  }
  if (claim.state === "in_progress") {
    throw new AppError("conflict", "This request is being processed. Retry with the same key.");
  }
  return claim;
}

export async function replayIdempotency<T extends IdempotencyPayload>(
  options: Options<T>,
  prepared: Prepared,
  response: { response_code: number; response_body: IdempotencyPayload },
): Promise<T> {
  if (response.response_code !== options.responseCode)
    throw new Error("Stored idempotent response has an unexpected status");
  const body = options.responseEncryption
    ? await decryptIdempotencyResponse(
        response.response_body,
        prepared.binding,
        options.responseEncryption,
      )
    : response.response_body;
  const parsed = options.responseSchema.safeParse(body);
  if (!parsed.success) throw new Error("Stored idempotent response violates its contract");
  return parsed.data;
}

export async function finishIdempotency<T extends IdempotencyPayload>(
  trx: DatabaseTransaction,
  options: Options<T>,
  prepared: Prepared,
  lockToken: string,
  body: T,
): Promise<T> {
  const parsed = options.responseSchema.safeParse(body);
  if (!parsed.success) throw new Error("Idempotent response violates its contract");
  const stored = options.responseEncryption
    ? await encryptIdempotencyResponse(parsed.data, prepared.binding, options.responseEncryption)
    : parsed.data;
  const completed = await completeIdempotentRequest(trx, {
    ...prepared.request,
    lock_token: lockToken,
    response_code: options.responseCode,
    response_body: stored,
  });
  if (!completed)
    throw new AppError("conflict", "Request ownership changed. Retry with the same key.");
  return parsed.data;
}
