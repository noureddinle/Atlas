import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { ledgerTransactionColumns, qualifiedLedgerEntryColumns } from "./columns.js";
import type {
  LedgerEntry,
  LedgerScope,
  LedgerTransaction,
  LedgerTransactionPage,
  LedgerTransactionTarget,
  ListMerchantLedgerTransactionsInput,
} from "./types.js";
import { ledgerIdempotencyKey, normalizeLedgerScope, normalizeLedgerUuid } from "./validation.js";

function scopedTransactions(db: Kysely<Database>, input: LedgerScope) {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("ledger_transactions")
    .select(ledgerTransactionColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .$narrowType<{ merchant_id: string }>();
}

export function findLedgerTransactionById(
  db: Kysely<Database>,
  input: LedgerTransactionTarget,
): Promise<LedgerTransaction | undefined> {
  return scopedTransactions(db, input)
    .where("id", "=", normalizeLedgerUuid(input.transaction_id))
    .executeTakeFirst();
}

export function findLedgerTransactionByIdempotencyKey(
  db: Kysely<Database>,
  input: LedgerScope & { idempotency_key: string },
): Promise<LedgerTransaction | undefined> {
  const scope = normalizeLedgerScope(input);
  return scopedTransactions(db, scope)
    .where("idempotency_key", "=", ledgerIdempotencyKey(scope, input.idempotency_key))
    .executeTakeFirst();
}

export function listLedgerEntriesForTransaction(
  db: Kysely<Database>,
  input: LedgerTransactionTarget,
): Promise<LedgerEntry[]> {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("ledger_entries")
    .innerJoin("ledger_transactions", "ledger_transactions.id", "ledger_entries.transaction_id")
    .select(qualifiedLedgerEntryColumns)
    .where("ledger_transactions.merchant_id", "=", scope.merchant_id)
    .where("ledger_transactions.mode", "=", scope.mode)
    .where("ledger_entries.transaction_id", "=", normalizeLedgerUuid(input.transaction_id))
    .orderBy("ledger_entries.id", "asc")
    .execute();
}

export async function listMerchantLedgerTransactions(
  db: Kysely<Database>,
  input: ListMerchantLedgerTransactionsInput,
): Promise<LedgerTransactionPage> {
  const scope = normalizeLedgerScope(input);
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Ledger page limit must be between 1 and 100");
  let query = scopedTransactions(db, scope)
    .orderBy("posted_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_transaction_id !== undefined)
    query = query.where(sql<boolean>`
    (ledger_transactions.posted_at, ledger_transactions.id) < (
      SELECT cursor.posted_at, cursor.id FROM public.ledger_transactions AS cursor
      WHERE cursor.id = ${normalizeLedgerUuid(input.after_transaction_id)}::uuid
        AND cursor.merchant_id = ${scope.merchant_id}::uuid
        AND cursor.mode = ${scope.mode}::public.env_mode
    )
  `);
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
