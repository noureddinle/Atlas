import type { RecoverPayoutsPayload } from "@atlas/contract";
import { type DatabaseClient, listRecoverablePayouts } from "@atlas/db";
import {
  type JobHandler,
  type JobQueue,
  processPayoutJob,
  recoverPayoutsJob,
} from "@atlas/infra";

const PAGE_SIZE = 100;
const STALE_AFTER_MS = 5 * 60_000;
const DEDUP_WINDOW_SECONDS = 60;

export interface PayoutRecoveryHandlerOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export function createPayoutRecoveryHandler({
  db,
  queue,
}: PayoutRecoveryHandlerOptions): JobHandler<RecoverPayoutsPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    const staleBefore =
      payload.cursor?.staleBefore ??
      new Date(Date.now() - STALE_AFTER_MS).toISOString();

    const payouts = await listRecoverablePayouts(db, {
      stale_before: new Date(staleBefore),
      limit: PAGE_SIZE,
      ...(payload.cursor
        ? { after_payout_id: payload.cursor.afterPayoutId }
        : {}),
    });

    let enqueued = 0;

    for (const payout of payouts) {
      context.signal.throwIfAborted();

      const id = await queue.send(
        processPayoutJob,
        {
          version: 1,
          merchantId: payout.merchant_id,
          mode: payout.mode,
          payoutId: payout.payout_id,
        },
        {
          singletonKey: payout.payout_id,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );

      if (id !== null) enqueued += 1;
    }

    context.signal.throwIfAborted();

    const last = payouts.at(-1);

    if (payouts.length === PAGE_SIZE && last !== undefined) {
      await queue.send(
        recoverPayoutsJob,
        {
          version: 1,
          cursor: {
            staleBefore,
            afterPayoutId: last.payout_id,
          },
        },
        {
          singletonKey: `${staleBefore}:${last.payout_id}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.signal.throwIfAborted();

    context.logger.info(
      {
        staleBefore,
        candidates: payouts.length,
        enqueued,
        deduplicated: payouts.length - enqueued,
      },
      "Payout recovery page queued",
    );
  };
}