import type { Database } from "../../client/types.js";
export const refundColumns = [
  "id",
  "payment_id",
  "merchant_id",
  "mode",
  "currency",
  "payment_provider_id",
  "wallet_id",
  "merchant_payment_provider_account_id",
  "amount_minor",
  "status",
  "provider_refund_reference",
  "reservation_transaction_id",
  "completion_transaction_id",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["refunds"])[];
export const qualifiedRefundColumns = refundColumns.map((column) => `refunds.${column}` as const);
