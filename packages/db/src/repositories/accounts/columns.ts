import type { Database } from "../../client/types.js";

export const accountColumns = [
  "id",
  "merchant_id",
  "holder_name",
  "bank_name",
  "rib_last4",
  "is_default",
  "disabled_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["accounts"])[];

export const qualifiedAccountColumns = accountColumns.map(
  (column) => `accounts.${column}` as const,
);
