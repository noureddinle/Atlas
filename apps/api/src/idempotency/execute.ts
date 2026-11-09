import { withTransaction } from "@software/db";
import {
  claimIdempotency,
  finishIdempotency,
  prepareIdempotency,
  replayIdempotency,
} from "./lifecycle.js";
import type { IdempotencyOptions, IdempotencyPayload } from "./types.js";

export async function executeIdempotently<T extends IdempotencyPayload>(
  options: IdempotencyOptions<T>,
): Promise<T> {
  const prepared = prepareIdempotency(options);
  return withTransaction(options.db, async (trx) => {
    await options.authorize(trx);
    const claim = await claimIdempotency(trx, prepared);
    if (claim.state === "replay") return replayIdempotency(options, prepared, claim);
    return finishIdempotency(trx, options, prepared, claim.lock_token, await options.execute(trx));
  });
}
