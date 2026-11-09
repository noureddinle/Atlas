import type { Database } from "../../client/types.js";
export const settlementColumns = [
  "id",
  "merchant_id",
  "payment_provider_id",
  "mode",
  "wallet_id",
  "merchant_payment_provider_account_id",
  "provider_reference",
  "confirmation_source",
  "period_start",
  "period_end",
  "gross_minor",
  "fees_minor",
  "net_minor",
  "currency",
  "settled_at",
  "created_at",
] as const satisfies readonly (keyof Database["settlements"])[];
export const settlementLineColumns = [
  "id",
  "settlement_id",
  "payment_id",
  "provider_transaction_reference",
  "amount_minor",
  "fee_minor",
  "matched",
  "posting_transaction_id",
] as const satisfies readonly (keyof Database["settlement_lines"])[];
