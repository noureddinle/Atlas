import type { Database } from "../../client/types.js";

export const ledgerTransactionColumns = [
  "id",
  "merchant_id",
  "type",
  "payment_id",
  "payout_id",
  "refund_id",
  "pot_transfer_id",
  "reversal_of",
  "description",
  "created_by",
  "posted_at",
] as const satisfies readonly (keyof Database["ledger_transactions"])[];

export const ledgerEntryColumns = [
  "id",
  "transaction_id",
  "account_id",
  "direction",
  "amount_minor",
  "currency",
  "created_at",
] as const satisfies readonly (keyof Database["ledger_entries"])[];

export const qualifiedLedgerEntryColumns = ledgerEntryColumns.map(
  (column) => `ledger_entries.${column}` as const,
);
