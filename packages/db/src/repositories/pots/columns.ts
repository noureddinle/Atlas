import type { Database } from "../../client/types.js";

export const potColumns = [
  "id",
  "merchant_id",
  "wallet_id",
  "payment_provider_id",
  "ledger_account_id",
  "currency",
  "name",
  "target_amount_minor",
  "status",
  "provider_pot_reference",
  "opening_started_at",
  "closed_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["pots"])[];

export const qualifiedPotColumns = potColumns.map(
  (column) => `pots.${column}` as const,
);