import type {
  RecoverPotOpeningsPayload,
  RecoverPotTransfersPayload,
} from "@atlas/contract";
import {
  type DatabaseClient,
  listRecoverablePotOpenings,
  listRecoverablePotTransfers,
} from "@atlas/db";
import {
  type JobHandler,
  type JobQueue,
  processPotOpeningJob,
  processPotTransferJob,
  recoverPotOpeningsJob,
  recoverPotTransfersJob,
} from "@atlas/infra";

const PAGE_SIZE = 100;
const STALE_AFTER_MS = 5 * 60_000;
const DEDUP_WINDOW_SECONDS = 60;

export interface PotOpeningRecoveryHandlerOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export interface PotTransferRecoveryHandlerOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export function createPotOpeningRecoveryHandler({
  db,
  queue,
}: PotOpeningRecoveryHandlerOptions): JobHandler<RecoverPotOpeningsPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    const staleBefore =
      payload.cursor?.staleBefore ??
      new Date(Date.now() - STALE_AFTER_MS).toISOString();

    const pots = await listRecoverablePotOpenings(db, {
      stale_before: new Date(staleBefore),
      limit: PAGE_SIZE,
      ...(payload.cursor
        ? { after_pot_id: payload.cursor.afterPotId }
        : {}),
    });

    let enqueued = 0;

    for (const pot of pots) {
      context.signal.throwIfAborted();

      const id = await queue.send(
        processPotOpeningJob,
        {
          version: 1,
          merchantId: pot.merchant_id,
          potId: pot.pot_id,
        },
        {
          singletonKey: pot.pot_id,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );

      if (id !== null) enqueued += 1;
    }

    context.signal.throwIfAborted();

    const last = pots.at(-1);

    if (pots.length === PAGE_SIZE && last !== undefined) {
      await queue.send(
        recoverPotOpeningsJob,
        {
          version: 1,
          cursor: {
            staleBefore,
            afterPotId: last.pot_id,
          },
        },
        {
          singletonKey: `${staleBefore}:${last.pot_id}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.signal.throwIfAborted();

    context.logger.info(
      {
        staleBefore,
        candidates: pots.length,
        enqueued,
        deduplicated: pots.length - enqueued,
      },
      "Pot opening recovery page queued",
    );
  };
}

export function createPotTransferRecoveryHandler({
  db,
  queue,
}: PotTransferRecoveryHandlerOptions): JobHandler<RecoverPotTransfersPayload> {
  return async (payload, context) => {
    context.signal.throwIfAborted();

    const staleBefore =
      payload.cursor?.staleBefore ??
      new Date(Date.now() - STALE_AFTER_MS).toISOString();

    const transfers = await listRecoverablePotTransfers(db, {
      stale_before: new Date(staleBefore),
      limit: PAGE_SIZE,
      ...(payload.cursor
        ? { after_pot_transfer_id: payload.cursor.afterPotTransferId }
        : {}),
    });

    let enqueued = 0;

    for (const transfer of transfers) {
      context.signal.throwIfAborted();

      const id = await queue.send(
        processPotTransferJob,
        {
          version: 1,
          merchantId: transfer.merchant_id,
          potId: transfer.pot_id,
          potTransferId: transfer.pot_transfer_id,
        },
        {
          singletonKey: transfer.pot_transfer_id,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );

      if (id !== null) enqueued += 1;
    }

    context.signal.throwIfAborted();

    const last = transfers.at(-1);

    if (transfers.length === PAGE_SIZE && last !== undefined) {
      await queue.send(
        recoverPotTransfersJob,
        {
          version: 1,
          cursor: {
            staleBefore,
            afterPotTransferId: last.pot_transfer_id,
          },
        },
        {
          singletonKey: `${staleBefore}:${last.pot_transfer_id}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.signal.throwIfAborted();

    context.logger.info(
      {
        staleBefore,
        candidates: transfers.length,
        enqueued,
        deduplicated: transfers.length - enqueued,
      },
      "Pot transfer recovery page queued",
    );
  };
}