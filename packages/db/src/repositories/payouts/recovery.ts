import type { DatabaseClient } from "../../client/types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";
import type { PayoutTarget } from "./types.js";

export interface ListRecoverablePayoutsInput {
  stale_before: Date;
  after_payout_id?: string;
  limit?: number;
}

export async function listRecoverablePayouts(
  db: DatabaseClient,
  input: ListRecoverablePayoutsInput,
): Promise<PayoutTarget[]> {
  const limit = input.limit ?? 100;

  if (
    !(input.stale_before instanceof Date) ||
    !Number.isFinite(input.stale_before.getTime())
  ) {
    throw new RangeError("Payout recovery cutoff must be a valid date");
  }

  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Payout recovery limit must be between 1 and 100");
  }

  const cutoff = new Date(input.stale_before.getTime());
  const afterId =
    input.after_payout_id === undefined
      ? undefined
      : normalizeLedgerUuid(input.after_payout_id);

  let query = db
    .selectFrom("payouts")
    .select(["id as payout_id", "merchant_id", "mode"])
    .where("payment_provider_id", "is not", null)
    .where("reservation_transaction_id", "is not", null)
    .where("provider_account_id", "is not", null)
    .where("account_verification_id", "is not", null)
    .where((eb) =>
      eb.or([
        eb.and([
          eb("status", "=", "requested"),
          eb("requested_at", "<", cutoff),
        ]),
        eb.and([
          eb("status", "=", "processing"),
          eb("processing_started_at", "<", cutoff),
        ]),
      ]),
    );

  if (afterId !== undefined) {
    query = query.where("id", ">", afterId);
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}