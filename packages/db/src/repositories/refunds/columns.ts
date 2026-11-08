import type { Database } from "../../client/types.js";
export const refundColumns = [
  "id",
  "payment_id",
  "merchant_id",
  "mode",
  "currency",
  "acquirer_id",
  "wallet_id",
  "merchant_acquirer_account_id",
  "amount_minor",
  "status",
  "acquirer_ref",
  "reservation_transaction_id",
  "completion_transaction_id",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["refunds"])[];
export const qualifiedRefundColumns = refundColumns.map((column) => `refunds.${column}` as const);
