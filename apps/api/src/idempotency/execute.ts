import { IdempotencyKeySchema } from "@software/contract";
import {
  beginIdempotentRequest,
  completeIdempotentRequest,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import {
  decryptIdempotencyResponse,
  encryptIdempotencyResponse,
} from "./encryption.js";
import { createRequestHash } from "./hash.js";
import type {
  IdempotencyOptions,
  IdempotencyPayload,
} from "./types.js";

export async function executeIdempotently<
  T extends IdempotencyPayload,
>(options: IdempotencyOptions<T>): Promise<T> {
  const parsedKey = IdempotencyKeySchema.safeParse(options.key);

  if (!parsedKey.success) {
    throw new AppError(
      "validation_error",
      "A valid Idempotency-Key is required.",
    );
  }

  if (
    !Number.isInteger(options.responseCode) ||
    options.responseCode < 200 ||
    options.responseCode > 299
  ) {
    throw new RangeError(
      "The idempotent success status must be between 200 and 299",
    );
  }

  const request = {
    ...options.scope,
    idempotency_key: parsedKey.data,
    request_hash: createRequestHash(options),
    request_method: options.method,
    request_path: options.path,
  };

  const binding = {
    ...request,
    response_code: options.responseCode,
  };

  const encryption = options.responseEncryption;

  return withTransaction(options.db, async (trx) => {
    await options.authorize(trx);

    const claim = await beginIdempotentRequest(trx, request);

    if (claim.state === "mismatch") {
      throw new AppError(
        "idempotency_conflict",
        "Idempotency-Key was used for a different request.",
      );
    }

    if (claim.state === "in_progress") {
      throw new AppError(
        "conflict",
        "This request is being processed. Retry with the same key.",
      );
    }

    if (claim.state === "replay") {
      if (claim.response_code !== options.responseCode) {
        throw new Error(
          "Stored idempotent response has an unexpected status",
        );
      }

      const body = encryption
        ? await decryptIdempotencyResponse(
            claim.response_body,
            binding,
            encryption,
          )
        : claim.response_body;

      const parsed = options.responseSchema.safeParse(body);

      if (!parsed.success) {
        throw new Error(
          "Stored idempotent response violates its contract",
        );
      }

      return parsed.data;
    }

    const parsed = options.responseSchema.safeParse(
      await options.execute(trx),
    );

    if (!parsed.success) {
      throw new Error(
        "Idempotent response violates its contract",
      );
    }

    const stored = encryption
      ? await encryptIdempotencyResponse(
          parsed.data,
          binding,
          encryption,
        )
      : parsed.data;

    const completed = await completeIdempotentRequest(trx, {
      ...request,
      lock_token: claim.lock_token,
      response_code: options.responseCode,
      response_body: stored,
    });

    if (!completed) {
      throw new AppError(
        "conflict",
        "Request ownership changed. Retry with the same key.",
      );
    }

    return parsed.data;
  });
}