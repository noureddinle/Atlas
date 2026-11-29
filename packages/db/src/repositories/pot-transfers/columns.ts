import type { Database } from "../../client/types.js";

export const potTransferColumns = [
  "id",
  "merchant_id",
  "wallet_id",
  "source_pot_id",
  "destination_pot_id",
  "source_earmark_id",
  "payment_provider_id",
  "currency",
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
