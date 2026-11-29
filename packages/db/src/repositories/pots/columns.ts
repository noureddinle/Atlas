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
  "rib_last4",
  "opening_started_at",
  "closing_started_at",
  "closure_attempt_id",
  "closed_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["pots"])[];

export const qualifiedPotColumns = potColumns.map((column) => `pots.${column}` as const);
