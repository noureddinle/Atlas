import type { RecoverRefundsPayload } from "@atlas/contract";
import { type DatabaseClient, listRecoverableRefunds } from "@atlas/db";
import { type JobHandler, type JobQueue, processRefundJob, recoverRefundsJob } from "@atlas/infra";

const PAGE_SIZE = 100;
const STALE_AFTER_MS = 5 * 60_000;
const DEDUP_WINDOW_SECONDS = 60;

export interface RefundRecoveryHandlerOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export function createRefundRecoveryHandler({
  db,
  queue,
}: RefundRecoveryHandlerOptions): JobHandler<RecoverRefundsPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    const staleBefore =
      payload.cursor?.staleBefore ?? new Date(Date.now() - STALE_AFTER_MS).toISOString();

    const refunds = await listRecoverableRefunds(db, {
      stale_before: new Date(staleBefore),
      limit: PAGE_SIZE,
      ...(payload.cursor ? { after_refund_id: payload.cursor.afterRefundId } : {}),
    });

    let enqueued = 0;

    for (const refund of refunds) {
      context.signal.throwIfAborted();

      const id = await queue.send(
        processRefundJob,
        {
          version: 1,
          merchantId: refund.merchant_id,
          refundId: refund.refund_id,
        },
        {
          singletonKey: refund.refund_id,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );

      if (id !== null) enqueued += 1;
    }

    context.signal.throwIfAborted();

    const last = refunds.at(-1);

    if (refunds.length === PAGE_SIZE && last !== undefined) {
      await queue.send(
        recoverRefundsJob,
        {
          version: 1,
          cursor: {
            staleBefore,
            afterRefundId: last.refund_id,
          },
        },
        {
          singletonKey: `${staleBefore}:${last.refund_id}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.signal.throwIfAborted();

    context.logger.info(
      {
        staleBefore,
        candidates: refunds.length,
        enqueued,
        deduplicated: refunds.length - enqueued,
      },
      "Refund recovery page queued",
    );
  };
}
