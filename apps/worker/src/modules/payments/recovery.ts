import type { RecoverPaymentsPayload } from "@atlas/contract";
import { type DatabaseClient, listRecoverablePayments } from "@atlas/db";
import {
  type JobHandler,
  type JobQueue,
  processPaymentJob,
  recoverPaymentsJob,
} from "@atlas/infra";

const PAGE_SIZE = 100;
const STALE_AFTER_MS = 5 * 60_000;
const DEDUP_WINDOW_SECONDS = 60;

export interface PaymentRecoveryHandlerOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export function createPaymentRecoveryHandler({
  db,
  queue,
}: PaymentRecoveryHandlerOptions): JobHandler<RecoverPaymentsPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    const staleBefore =
      payload.cursor?.staleBefore ??
      new Date(Date.now() - STALE_AFTER_MS).toISOString();

    const payments = await listRecoverablePayments(db, {
      stale_before: new Date(staleBefore),
      limit: PAGE_SIZE,
      ...(payload.cursor
        ? { after_payment_id: payload.cursor.afterPaymentId }
        : {}),
    });

    let enqueued = 0;

    for (const payment of payments) {
      context.signal.throwIfAborted();

      const id = await queue.send(
        processPaymentJob,
        {
          version: 1,
          merchantId: payment.merchant_id,
          paymentId: payment.payment_id,
        },
        {
          singletonKey: payment.payment_id,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );

      if (id !== null) enqueued += 1;
    }

    context.signal.throwIfAborted();

    const last = payments.at(-1);

    if (payments.length === PAGE_SIZE && last !== undefined) {
      await queue.send(
        recoverPaymentsJob,
        {
          version: 1,
          cursor: {
            staleBefore,
            afterPaymentId: last.payment_id,
          },
        },
        {
          singletonKey: `${staleBefore}:${last.payment_id}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.signal.throwIfAborted();

    context.logger.info(
      {
        staleBefore,
        candidates: payments.length,
        enqueued,
        deduplicated: payments.length - enqueued,
      },
      "Payment recovery page queued",
    );
  };
}