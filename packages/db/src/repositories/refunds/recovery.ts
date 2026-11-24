import type { DatabaseClient } from "../../client/types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";
import type { RefundTarget } from "./types.js";

export interface ListRecoverableRefundsInput {
  stale_before: Date;
  after_refund_id?: string;
  limit?: number;
}

export async function listRecoverableRefunds(
  db: DatabaseClient,
  input: ListRecoverableRefundsInput,
): Promise<RefundTarget[]> {
  const limit = input.limit ?? 100;

  if (!(input.stale_before instanceof Date) || !Number.isFinite(input.stale_before.getTime())) {
    throw new RangeError("Refund recovery cutoff must be a valid date");
  }

  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Refund recovery limit must be between 1 and 100");
  }

  const cutoff = new Date(input.stale_before.getTime());
  const afterId =
    input.after_refund_id === undefined ? undefined : normalizeLedgerUuid(input.after_refund_id);

  let query = db
    .selectFrom("refunds")
    .select(["id as refund_id", "merchant_id"])
    .where("merchant_id", "is not", null)
    .where("currency", "is not", null)
    .where("payment_provider_id", "is not", null)
    .where("wallet_id", "is not", null)
    .where("provider_account_id", "is not", null)
    .where("reservation_transaction_id", "is not", null)
    .where("request_hash", "is not", null)
    .where("idempotency_key", "is not", null)
    .where("reason", "is not", null)
    .where((eb) =>
      eb.or([
        eb.and([
          eb("status", "=", "requested"),
          eb("created_at", "<", cutoff),
        ]),
        eb.and([
          eb("status", "in", ["processing", "pending"]),
          eb("processing_started_at", "<", cutoff),
        ]),
      ]),
    );

  if (afterId !== undefined) {
    query = query.where("id", ">", afterId);
  }

  return query
    .$narrowType<{ merchant_id: string }>()
    .orderBy("id", "asc")
    .limit(limit)
    .execute();
}