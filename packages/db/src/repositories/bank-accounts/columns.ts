import type { Database } from "../../client/types.js";

export const bankAccountColumns = [
  "id",
  "merchant_id",
  "holder_name",
  "bank_name",
  "rib_last4",
  "is_default",
  "disabled_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["bank_accounts"])[];

export const qualifiedBankAccountColumns = bankAccountColumns.map(
  (column) => `bank_accounts.${column}` as const,
);
