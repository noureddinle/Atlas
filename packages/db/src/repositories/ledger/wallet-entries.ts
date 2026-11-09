import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import {
  assertBigintId,
  pageLimit,
} from "../shared/validation.js";
import type { WalletTarget } from "../wallets/types.js";
import type {
  ListWalletLedgerEntriesInput,
  WalletLedgerBucket,
  WalletLedgerEntry,
  WalletLedgerEntryPage,
  WalletLedgerEntryTarget,
} from "./types.js";
import {
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "./validation.js";

const selection = [
  "entries.id",
  "entries.transaction_id",
  "wallets.id as wallet_id",
  "entries.direction",
  "entries.amount_minor",
  "entries.currency",
  "entries.created_at",
  sql<WalletLedgerBucket>`
    CASE accounts.type
      WHEN 'merchant_pending' THEN 'pending'
      WHEN 'merchant_available' THEN 'available'
      ELSE 'reserved'
    END
  `.as("bucket"),
] as const;

function scopedWalletEntries(
  db: Kysely<Database>,
  input: WalletTarget,
) {
  const scope = normalizeLedgerScope(input);
  const walletId = normalizeLedgerUuid(input.wallet_id);

  if (
    typeof input.currency !== "string" ||
    !/^[A-Z]{3}$/.test(input.currency)
  ) {
    throw new RangeError(
      "Ledger currency must contain three uppercase letters",
    );
  }

  return db
    .selectFrom("ledger_entries as entries")
    .innerJoin(
      "ledger_accounts as accounts",
      "accounts.id",
      "entries.account_id",
    )
    .innerJoin(
      "ledger_transactions as transactions",
      "transactions.id",
      "entries.transaction_id",
    )
    .innerJoin(
      "wallets",
      "wallets.id",
      "accounts.wallet_id",
    )
    .where("wallets.id", "=", walletId)
    .where("wallets.merchant_id", "=", scope.merchant_id)
    .where("wallets.mode", "=", scope.mode)
    .where("wallets.currency", "=", input.currency)
    .where("accounts.mode", "=", scope.mode)
    .where("accounts.currency", "=", input.currency)
    .where("accounts.type", "in", [
      "merchant_pending",
      "merchant_available",
      "merchant_reserved",
    ])
    .where(
      "transactions.merchant_id",
      "=",
      scope.merchant_id,
    )
    .where("transactions.mode", "=", scope.mode)
    .where("entries.currency", "=", input.currency);
}

export function findWalletLedgerEntryById(
  db: Kysely<Database>,
  input: WalletLedgerEntryTarget,
): Promise<WalletLedgerEntry | undefined> {
  assertBigintId(input.entry_id, "Wallet ledger entry ID");

  return scopedWalletEntries(db, input)
    .select(selection)
    .where("entries.id", "=", input.entry_id)
    .executeTakeFirst();
}

export async function listWalletLedgerEntries(
  db: Kysely<Database>,
  input: ListWalletLedgerEntriesInput,
): Promise<WalletLedgerEntryPage> {
  const limit = pageLimit(input.limit, "Wallet ledger");

  let query = scopedWalletEntries(db, input)
    .select(selection)
    .orderBy("entries.id", "desc")
    .limit(limit + 1);

  if (input.after_entry_id !== undefined) {
    assertBigintId(
      input.after_entry_id,
      "Wallet ledger cursor",
    );

    const cursor = scopedWalletEntries(db, input)
      .select("entries.id")
      .where("entries.id", "=", input.after_entry_id);

    query = query.where("entries.id", "<", cursor);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);

  return {
    items,
    next_cursor:
      rows.length > limit
        ? (items[items.length - 1]?.id ?? null)
        : null,
  };
}