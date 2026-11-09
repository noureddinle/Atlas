import type { Database } from "../../client/types.js";

// Default projection: no raw body or headers. Payloads are only returned to the
// trusted callback worker through the claim command.
export const paymentProviderCallbackColumns = [
  "id",
  "payment_provider_id",
  "dedupe_key",
  "payment_id",
  "signature_valid",
  "received_at",
  "processed_at",
  "process_error",
  "attempts",
  "next_attempt_at",
] as const satisfies readonly (keyof Database["payment_provider_callbacks"])[];

export const paymentProviderCallbackPayloadColumns = [
  ...paymentProviderCallbackColumns,
  "raw_body",
  "headers",
] as const satisfies readonly (keyof Database["payment_provider_callbacks"])[];
