import type { FieldEncryptor } from "@software/crypto";
import {
  claimDueWebhookDeliveries,
  type DatabaseClient,
  recordWebhookDeliveryFailed,
  recordWebhookDeliverySucceeded,
  withTransaction,
} from "@software/db";
import {
  parseRetry,
  type PublicHttpsSender,
} from "@software/infra";
import { sendWebhookDelivery } from "./delivery.js";

const LEASE_SECONDS = 120;

// Stop network work before the database lease expires.
const ATTEMPT_BUDGET_MS = (LEASE_SECONDS - 30) * 1_000;

export function createWebhookDeliveryService({
  db,
  encryption,
  sender,
}: {
  db: DatabaseClient;
  encryption: Pick<FieldEncryptor, "decrypt">;
  sender: PublicHttpsSender;
}) {
  async function deliverNext(
    signal?: AbortSignal,
  ): Promise<"idle" | "succeeded" | "failed" | "stale"> {
    signal?.throwIfAborted();

    const deadline = AbortSignal.timeout(ATTEMPT_BUDGET_MS);
    const attemptSignal = signal
      ? AbortSignal.any([signal, deadline])
      : deadline;

    const [delivery] = await withTransaction(db, async (trx) => {
      attemptSignal.throwIfAborted();

      const claims = await claimDueWebhookDeliveries(trx, {
        limit: 1,
        lease_seconds: LEASE_SECONDS,
      });

      attemptSignal.throwIfAborted();

      return claims;
    });

    attemptSignal.throwIfAborted();

    if (!delivery) return "idle";

    const outcome = await sendWebhookDelivery(
      delivery,
      encryption,
      sender,
      attemptSignal,
    );

    const { response } = outcome;

    // Database errors propagate so an unrecorded attempt remains recoverable.
    const recorded = await withTransaction(db, (trx) => {
      const target = {
        delivery_id: delivery.delivery_id,
        claim_token: delivery.claim_token,
        attempt: delivery.attempt,
      };

      if (
        response &&
        response.statusCode >= 200 &&
        response.statusCode <= 299
      ) {
        return recordWebhookDeliverySucceeded(trx, {
          ...target,
          response_code: response.statusCode,
          response_ms: response.durationMs,
        });
      }

      const retryAfterSeconds = parseRetry(response?.retryAfter);

      return recordWebhookDeliveryFailed(trx, {
        ...target,
        response_code: response?.statusCode ?? null,
        response_ms: response?.durationMs ?? null,
        error_code: response
          ? `http_${response.statusCode}`
          : (outcome.errorCode ?? "delivery_failed"),
        ...(retryAfterSeconds === undefined
          ? {}
          : { retry_after_seconds: retryAfterSeconds }),
      });
    });

    if (recorded === undefined) return "stale";

    return recorded.status === "succeeded" ? "succeeded" : "failed";
  }

  return { deliverNext };
}

export type WebhookDeliveryService = ReturnType<
  typeof createWebhookDeliveryService
>;