import type { Database } from "../../client/types.js";

export const payoutColumns = [
  "id",
  "merchant_id",
  "wallet_id",
  "bank_account_id",
  "mode",
  "currency",
  "status",
  "amount_minor",
  "fee_minor",
  "payment_provider_id",
  "merchant_payment_provider_account_id",
  "bank_verification_id",
  "reservation_transaction_id",
  "completion_transaction_id",
  "provider_transfer_reference",
  "failure_reason",
  "requested_at",
  "processing_started_at",
  "paid_at",
  "updated_at",
] as const satisfies readonly (keyof Database["payouts"])[];
