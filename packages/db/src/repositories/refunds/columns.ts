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
  "failure_code",
  "reservation_transaction_id",
  "completion_transaction_id",
  "processing_started_at",
  "submitted_at",
  "succeeded_at",
  "failed_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["refunds"])[];

export const qualifiedRefundColumns = refundColumns.map((column) => `refunds.${column}` as const);
