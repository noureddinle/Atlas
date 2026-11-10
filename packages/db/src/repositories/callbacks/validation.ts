import { PaymentCallbackVerificationSchema } from "@software/contract";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { fingerprintCallbackBody } from "./privacy.js";
import type { RecordPaymentProviderCallbackInput } from "./types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";

export const CALLBACK_RETRY_SCHEDULE_SECONDS = [
  30,
  120,
  600,
  1_800,
  3_600,
  21_600,
  86_400,
] as const;

export const MAX_CALLBACK_ATTEMPTS =
  CALLBACK_RETRY_SCHEDULE_SECONDS.length + 1;

export const REJECTED_DEDUPE_PREFIX = "rejected:";

export function prepareCallbackRecord(
  input: RecordPaymentProviderCallbackInput,
) {
  assertPaymentProviderId(input.payment_provider_id);

  const fingerprint = fingerprintCallbackBody(input.raw_body);
  const parsed = PaymentCallbackVerificationSchema.safeParse(
    input.verification,
  );

  if (!parsed.success) {
    throw new RangeError("Invalid payment callback verification result");
  }

  const verification = parsed.data;

  if (
    verification.kind === "verified" &&
    verification.callback.dedupeKey.startsWith(REJECTED_DEDUPE_PREFIX)
  ) {
    throw new RangeError("Callback identity uses a reserved namespace");
  }

  return {
    payment_provider_id: input.payment_provider_id,
    payment_id: normalizeLedgerUuid(input.payment_id),
    verification,
    ...fingerprint,
  };
}