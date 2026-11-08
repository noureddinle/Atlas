import type { Database } from "../../client/types.js";

// Default projection: no raw body or headers. Payloads are only returned to the
// trusted callback worker through the claim command.
export const acquirerCallbackColumns = [
  "id",
  "acquirer_id",
  "dedupe_key",
  "payment_id",
  "signature_valid",
  "received_at",
  "processed_at",
  "process_error",
  "attempts",
  "next_attempt_at",
] as const satisfies readonly (keyof Database["acquirer_callbacks"])[];

export const acquirerCallbackPayloadColumns = [
  ...acquirerCallbackColumns,
  "raw_body",
  "headers",
] as const satisfies readonly (keyof Database["acquirer_callbacks"])[];
