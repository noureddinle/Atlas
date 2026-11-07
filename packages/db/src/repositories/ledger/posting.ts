import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockMerchantById } from "../merchants/queries.js";
import {
  LedgerIdempotencyConflictError,
  LedgerPostingError,
  LedgerReversalConflictError,
} from "./errors.js";
import {
  ledgerEntrySignature,
  type PreparedLedgerPosting,
  prepareLedgerPosting,
} from "./fingerprint.js";
import { lockLedgerPostingAccounts } from "./locking.js";
import { findLedgerTransactionById, listLedgerEntriesForTransaction } from "./queries.js";
import { lockLedgerBusinessReferences } from "./references.js";
import type { LedgerPostingResult, PostLedgerTransactionInput } from "./types.js";

// Internal entry point shared with reversals. Caller must roll back on errors.
export async function postPreparedLedgerTransaction(
  trx: Transaction<Database>,
  posting: PreparedLedgerPosting,
): Promise<LedgerPostingResult> {
  if (!(await lockMerchantById(trx, posting.merchant_id)))
    throw new LedgerPostingError("merchant_not_found");
  const previous = await trx
    .selectFrom("ledger_transactions")
    .select(["id", "request_hash"])
    .where("merchant_id", "=", posting.merchant_id)
    .where("mode", "=", posting.mode)
    .where("idempotency_key", "=", posting.idempotency_key)
    .executeTakeFirst();
  if (previous) {
    if (previous.request_hash !== posting.request_hash) throw new LedgerIdempotencyConflictError();
    const target = { ...posting, transaction_id: previous.id };
    const transaction = await findLedgerTransactionById(trx, target);
    const entries = await listLedgerEntriesForTransaction(trx, target);
    if (
      !transaction ||
      transaction.type !== posting.type ||
      transaction.created_by !== posting.created_by ||
      transaction.description !== posting.description ||
      transaction.payment_id !== posting.payment_id ||
      transaction.payout_id !== posting.payout_id ||
      transaction.refund_id !== posting.refund_id ||
      transaction.reversal_of !== posting.reversal_of ||
      ledgerEntrySignature(entries) !== ledgerEntrySignature(posting.entries)
    ) {
      throw new LedgerIdempotencyConflictError();
    }
    return { transaction, entries, replayed: true };
  }

  if (posting.reversal_of !== null) {
    const reversed = await trx
      .selectFrom("ledger_transactions")
      .select("id")
      .where("reversal_of", "=", posting.reversal_of)
      .executeTakeFirst();
    if (reversed) throw new LedgerReversalConflictError();
  }
  await lockLedgerBusinessReferences(trx, posting);
  const orderedEntries = await lockLedgerPostingAccounts(trx, posting);
  const inserted = await trx
    .insertInto("ledger_transactions")
    .values({
      merchant_id: posting.merchant_id,
      mode: posting.mode,
      type: posting.type,
      idempotency_key: posting.idempotency_key,
      request_hash: posting.request_hash,
      description: posting.description,
      created_by: posting.created_by,
      payment_id: posting.payment_id,
      payout_id: posting.payout_id,
      refund_id: posting.refund_id,
      reversal_of: posting.reversal_of,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await trx
    .insertInto("ledger_entries")
    .values(orderedEntries.map((entry) => ({ ...entry, transaction_id: inserted.id })))
    .execute();

  await appendAuditLog(trx, {
    merchant_id: posting.merchant_id,
    actor: posting.actor,
    action: posting.reversal_of === null ? "ledger.posted" : "ledger.reversed",
    target: { kind: "ledger_transaction", id: inserted.id },
    metadata: {
      mode: posting.mode,
      affected_count: BigInt(posting.entries.length),
      ...(posting.request_id === undefined ? {} : { request_id: posting.request_id }),
      ...(posting.reversal_of === null ? {} : { reversal_of: posting.reversal_of }),
    },
  });
  const target = { ...posting, transaction_id: inserted.id };
  const transaction = await findLedgerTransactionById(trx, target);
  if (!transaction) throw new LedgerPostingError("original_not_found");
  return {
    transaction,
    entries: await listLedgerEntriesForTransaction(trx, target),
    replayed: false,
  };
}

// Trusted business-service primitive. Authorize/validate the confirmed event
// and enforce operation-specific wallet limits before invoking this function.
export function postLedgerTransaction(
  trx: Transaction<Database>,
  input: PostLedgerTransactionInput,
): Promise<LedgerPostingResult> {
  return postPreparedLedgerTransaction(trx, prepareLedgerPosting(input));
}
