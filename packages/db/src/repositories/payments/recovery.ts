import type { DatabaseClient } from "../../client/types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";
import type { PaymentTarget } from "./types.js";

export interface ListRecoverablePaymentsInput {
  stale_before: Date;
  after_payment_id?: string;
  limit?: number;
}

export async function listRecoverablePayments(
  db: DatabaseClient,
  input: ListRecoverablePaymentsInput,
): Promise<PaymentTarget[]> {
  const limit = input.limit ?? 100;

  if (
    !(input.stale_before instanceof Date) ||
    !Number.isFinite(input.stale_before.getTime())
  ) {
    throw new RangeError("Payment recovery cutoff must be a valid date");
  }

  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Payment recovery limit must be between 1 and 100");
  }

  const cutoff = new Date(input.stale_before.getTime());
  const afterId =
    input.after_payment_id === undefined
      ? undefined
      : normalizeLedgerUuid(input.after_payment_id);

  let query = db
    .selectFrom("payments")
    .select(["id as payment_id", "merchant_id"])
    .where("request_hash", "is not", null)
    .where("idempotency_key", "is not", null)
    .where("wallet_id", "is not", null)
    .where("provider_account_id", "is not", null)
    .where((eb) =>
      eb.or([
        eb.and([
          eb("status", "=", "created"),
          eb("created_at", "<", cutoff),
        ]),
        eb.and([
          eb("status", "=", "pending"),
          eb("pending_at", "<", cutoff),
        ]),
      ]),
    );

  if (afterId !== undefined) {
    query = query.where("id", ">", afterId);
  }

  return query.orderBy("id", "asc").limit(limit).execute();
}