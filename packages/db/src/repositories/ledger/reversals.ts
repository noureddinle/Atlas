import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { LedgerPostingError } from "./errors.js";
import { prepareLedgerPosting } from "./fingerprint.js";
import { postPreparedLedgerTransaction } from "./posting.js";
import { findLedgerTransactionById, listLedgerEntriesForTransaction } from "./queries.js";
import type { LedgerPostingResult, ReverseLedgerTransactionInput } from "./types.js";
import {
  assertLedgerReason,
  ledgerIdempotencyKey,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "./validation.js";

export async function reverseLedgerTransaction(
  trx: Transaction<Database>,
  input: ReverseLedgerTransactionInput,
): Promise<LedgerPostingResult> {
  const scope = normalizeLedgerScope(input);
  const transactionId = normalizeLedgerUuid(input.transaction_id);
  const actor = normalizeLedgerActor(input.actor);
  const key = input.idempotency_key;
  ledgerIdempotencyKey(scope, key);
  const reason = input.reason;
  assertLedgerReason(reason);
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  if (!(await lockMerchantById(trx, scope.merchant_id)))
    throw new LedgerPostingError("merchant_not_found");
  const target = { ...scope, transaction_id: transactionId };
  const original = await findLedgerTransactionById(trx, target);
  if (!original) throw new LedgerPostingError("original_not_found");
  const entries = await listLedgerEntriesForTransaction(trx, target);
  const posting = prepareLedgerPosting(
    {
      ...scope,
      type: "adjustment",
      actor,
      reason,
      idempotency_key: key,
      payment_id: original.payment_id,
      payout_id: original.payout_id,
      refund_id: original.refund_id,
      pot_transfer_id: original.pot_transfer_id,
      ...(requestId === undefined ? {} : { request_id: requestId }),
      entries: entries.map((entry) => ({
        account_id: entry.account_id,
        currency: entry.currency,
        amount_minor: entry.amount_minor,
        direction: entry.direction === "debit" ? "credit" : "debit",
      })),
    },
    original.id,
  );
  return postPreparedLedgerTransaction(trx, posting);
}
