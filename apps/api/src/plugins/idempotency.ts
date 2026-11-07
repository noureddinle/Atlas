import { Value } from "@sinclair/typebox/value";
import { IDEMPOTENCY_KEY_HEADER, IdempotencyKeySchema } from "@software/contract/common";
import { AppError } from "@software/shared/errors";
import type { FastifyPluginAsync } from "fastify";

declare module "fastify" {
  interface FastifyRequest {
    idempotencyKey: string | null;
  }
}

/** Skeleton only: no deduplication guarantee until all TODOs below are implemented. */
export const idempotencyPlugin: FastifyPluginAsync = async (app) => {
  app.decorateRequest("idempotencyKey", null);
  app.addHook("onRequest", async (request) => {
    if (request.method !== "POST") return;
    const key = request.headers[IDEMPOTENCY_KEY_HEADER];
    if (key === undefined) return;
    if (!Value.Check(IdempotencyKeySchema, key)) {
      throw new AppError(
        "validation_error",
        IdempotencyKeySchema.description ?? "Invalid Idempotency-Key",
      );
    }
    request.idempotencyKey = key;
    // TODO: resolve authenticated merchant_id before looking up idempotency_keys.
    // TODO: hash method, path and canonical body; reject mismatched reuse with idempotency_conflict.
    // TODO: acquire a transaction-scoped lock; replay completed responses or reject in-flight duplicates.
    // TODO: store response_code/response_body atomically with the payment mutation and payment_events.
    // TODO: expire keys and release abandoned locks safely; never store or log card data.
  });
};
