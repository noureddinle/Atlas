import type { Database } from "../../client/types.js";

export const paymentProviderCallbackColumns = [
  "id",
  "payment_provider_id",
  "dedupe_key",
  "payment_id",
  "signature_valid",
  "body_sha256",
  "body_bytes",
  "received_at",
  "processed_at",
  "process_error",
  "attempts",
  "next_attempt_at",
] as const satisfies readonly (keyof Database["payment_provider_callbacks"])[];

export const paymentProviderCallbackPayloadColumns = [
  ...paymentProviderCallbackColumns,
  "normalized_payload",
] as const satisfies readonly (
  keyof Database["payment_provider_callbacks"]
)[];
