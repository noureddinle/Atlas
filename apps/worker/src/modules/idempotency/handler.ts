import type { PruneIdempotencyKeysPayload } from "@atlas/contract";
import { type DatabaseClient, pruneIdempotencyKeys, withTransaction } from "@atlas/db";
import type { JobHandler } from "@atlas/infra";

const BATCH_SIZE = 1_000;

export interface IdempotencyPruningHandlerOptions {
  db: DatabaseClient;
}

export function createIdempotencyPruningHandler({
  db,
}: IdempotencyPruningHandlerOptions): JobHandler<PruneIdempotencyKeysPayload> {
  return async (_payload, context) => {
    context.signal.throwIfAborted();

    const deletedCount = await withTransaction(db, async (trx) => {
      context.signal.throwIfAborted();

      const deleted = await pruneIdempotencyKeys(trx, {
        limit: BATCH_SIZE,
      });

      context.signal.throwIfAborted();

      return deleted;
    });

    context.signal.throwIfAborted();

    if (deletedCount > 0n) {
      context.logger.info(
        { deletedCount: Number(deletedCount) },
        "Idempotency cleanup batch processed",
      );
    }
  };
}
