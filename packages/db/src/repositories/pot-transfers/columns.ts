import type { Database } from "../../client/types.js";

export const potTransferColumns = [
  "id",
  "merchant_id",
  "pot_id",
  "source_earmark_id",
  "wallet_id",
  "payment_provider_id",
  "currency",
  "direction",
  "amount_minor",
  "status",
  "idempotency_key",
  "request_hash",
  "provider_transfer_reference",
  "reservation_transaction_id",
  "completion_transaction_id",
  "failure_code",
  "started_at",
  "completed_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["pot_transfers"])[];

export const qualifiedPotTransferColumns = potTransferColumns.map(
  (column) => `pot_transfers.${column}` as const,
);