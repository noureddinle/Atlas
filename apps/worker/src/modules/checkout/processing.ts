import { CheckoutSessionSchema } from "@software/contract";
import {
  appendAuditLog,
  appendOutboxEvent,
  type DatabaseClient,
  expireCheckoutSessions,
  withTransaction,
} from "@software/db";

export interface CheckoutExpiryServiceOptions {
  db: DatabaseClient;
  batchSize?: number;
}

export function createCheckoutExpiryProcessor({
  db,
  batchSize = 100,
}: CheckoutExpiryServiceOptions) {
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) {
    throw new RangeError("Checkout expiry batch size must be between 1 and 500");
  }

  async function expireBatch(signal?: AbortSignal) {
    signal?.throwIfAborted();

    return withTransaction(db, async (trx) => {
      signal?.throwIfAborted();

      const sessions = await expireCheckoutSessions(trx, { limit: batchSize });

      for (const session of sessions) {
        signal?.throwIfAborted();

        const checkoutSession = CheckoutSessionSchema.parse({
          id: session.id,
          merchantId: session.merchant_id,
          mode: session.mode,
          status: session.status,
          paymentId: session.payment_id,
          paymentLinkId: session.payment_link_id,
          customerId: session.customer_id,
          amountMinor: session.amount_minor.toString(),
          currency: session.currency,
          locale: session.locale,
          expiresAt: session.expires_at.toISOString(),
          completedAt: session.completed_at?.toISOString() ?? null,
          createdAt: session.created_at.toISOString(),
        });

        await appendAuditLog(trx, {
          merchant_id: session.merchant_id,
          actor: { kind: "system", name: "scheduler" },
          action: "checkout_session.expired",
          target: { kind: "checkout_session", id: session.id },
          metadata: { mode: session.mode },
        });

        signal?.throwIfAborted();

        await appendOutboxEvent(trx, {
          merchant_id: session.merchant_id,
          mode: session.mode,
          type: "checkout.expired",
          data: { checkoutSession },
        });
      }

      signal?.throwIfAborted();

      return {
        expiredCount: sessions.length,
        batchFull: sessions.length === batchSize,
      };
    });
  }

  return { expireBatch };
}

export type CheckoutExpiryProcessor = ReturnType<typeof createCheckoutExpiryProcessor>;