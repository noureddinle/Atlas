import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { PayoutError, PayoutOutcomeConflictError } from "./errors.js";
import type {
  PaymentProviderPayoutResultInput,
  Payout,
  PayoutProcessingInput,
  RecordPayoutSubmissionInput,
  ConfirmPayoutReturnedInput,
  PayoutReturnReasonCode,
} from "./types.js";

export const payoutFailureCodes = [
  "rejected",
  "invalid_destination",
  "account_closed",
  "compliance_rejected",
  "insufficient_payment_provider_funds",
  "transfer_failed",
] as const;

const payoutReturnReasonCodes = [
  "account_closed",
  "invalid_destination",
  "compliance_rejected",
  "bank_returned",
] as const satisfies readonly PayoutReturnReasonCode[];

export function preparePayoutProcessing(input: PayoutProcessingInput) {
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  return {
    ...normalizeLedgerScope(input),
    payout_id: normalizeLedgerUuid(input.payout_id),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

export function preparePayoutSubmission(input: RecordPayoutSubmissionInput) {
  const command = preparePayoutProcessing(input);
  assertPaymentProviderId(input.payment_provider_id);
  if (
    typeof input.provider_transfer_reference !== "string" ||
    !/^[!-~]{1,255}$/.test(input.provider_transfer_reference)
  )
    throw new RangeError(
      "Payment provider transfer reference must be 1-255 printable non-space ASCII characters",
    );
  return {
    ...command,
    payment_provider_id: input.payment_provider_id,
    provider_transfer_reference: input.provider_transfer_reference,
  };
}

export function preparePaymentProviderPayoutResult(input: PaymentProviderPayoutResultInput) {
  const command = preparePayoutSubmission(input);
  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  )
    throw new RangeError("Payment provider payout amount must be positive BIGINT centimes");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Payment provider payout currency must contain three uppercase letters");
  return { ...command, amount_minor: input.amount_minor, currency: input.currency };
}

export function preparePayoutReturn(input: ConfirmPayoutReturnedInput) {
  const command = preparePaymentProviderPayoutResult(input);
  const reference = input.provider_return_reference;
  const reasonCode = input.reason_code;
  const returnedAt = input.returned_at;

  if (
    typeof reference !== "string" ||
    !/^[!-~]{1,255}$/.test(reference)
  ) {
    throw new RangeError(
      "Payment provider return reference must be 1-255 printable non-space ASCII characters",
    );
  }

  if (!payoutReturnReasonCodes.some((code) => code === reasonCode)) {
    throw new RangeError("Unknown payout return reason code");
  }

  if (!(returnedAt instanceof Date) || !Number.isFinite(returnedAt.getTime())) {
    throw new RangeError("Payment provider return timestamp must be a valid Date");
  }

  return {
    ...command,
    provider_return_reference: reference,
    reason_code: reasonCode,
    returned_at: new Date(returnedAt.getTime()),
  };
}

type ManagedPayout = Payout & {
  payment_provider_id: number;
  reservation_transaction_id: string;
  provider_account_id: string;
};
export function assertManagedPayout(payout: Payout): asserts payout is ManagedPayout {
  if (
    payout.payment_provider_id === null ||
    payout.reservation_transaction_id === null ||
    payout.provider_account_id === null
  )
    throw new PayoutError("legacy_metadata_missing");
}

export function assertPayoutPaymentProvider(
  payout: Payout,
  input: { payment_provider_id: number; provider_transfer_reference: string },
): void {
  if (
    payout.payment_provider_id !== input.payment_provider_id ||
    (payout.provider_transfer_reference !== null &&
      payout.provider_transfer_reference !== input.provider_transfer_reference)
  )
    throw new PayoutOutcomeConflictError();
}

export function assertPayoutResult(
  payout: Payout,
  input: {
    payment_provider_id: number;
    provider_transfer_reference: string;
    amount_minor: bigint;
    currency: string;
  },
): void {
  assertPayoutPaymentProvider(payout, input);
  if (payout.amount_minor !== input.amount_minor || payout.currency !== input.currency)
    throw new PayoutOutcomeConflictError();
}

export function payoutProviderIdempotencyKey(payout: Payout): string {
  return `software:payout:${payout.id}`;
}
