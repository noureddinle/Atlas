import type { Database } from "../../client/types.js";

export const ledgerAccountColumns = [
  "id",
  "code",
  "type",
  "normal_balance",
  "wallet_id",
  "payment_provider_id",
  "mode",
  "currency",
  "allow_negative",
  "created_at",
] as const satisfies readonly (keyof Database["ledger_accounts"])[];

export const qualifiedLedgerAccountColumns = ledgerAccountColumns.map(
  (column) => `ledger_accounts.${column}` as const,
);
