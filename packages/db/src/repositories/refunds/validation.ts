import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { Payment } from "../payments/types.js";
import { RefundError, RefundOutcomeConflictError } from "./errors.js";
import type {
  ConfirmRefundFailedInput,
  ConfirmRefundSucceededInput,
  PaymentProviderRefundResultInput,
  RecordRefundSubmissionInput,
  Refund,
  RefundFailureCode,
  RefundProcessingInput,
  RefundReasonCode,
  RefundScope,
} from "./types.js";

const refundReasonCodes = [
  "requested_by_customer",
  "duplicate",
  "fraudulent",
] as const satisfies readonly RefundReasonCode[];

export const refundFailureCodes = [
  "provider_rejected",
  "payment_not_refundable",
  "refund_window_expired",
  "compliance_rejected",
] as const satisfies readonly RefundFailureCode[];

type ManagedRefund = Refund & {
  merchant_id: string;
  mode: RefundScope["mode"];
  currency: string;
  payment_provider_id: number;
  wallet_id: string;
  merchant_payment_provider_account_id: string;
  reservation_transaction_id: string;
};

type RefundPayment = Payment & {
  wallet_id: string;
  merchant_payment_provider_account_id: string;
  provider_transaction_reference: string;
  capture_transaction_id: string;
};

function normalizeProviderReference(value: string): string {
  if (typeof value !== "string" || !/^[!-~]{1,255}$/.test(value)) {
    throw new RangeError(
      "Provider reference must contain 1-255 printable non-space ASCII characters",
    );
  }
  return value;
}

export function prepareRefundProcessing(input: RefundProcessingInput) {
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);

  return {
    ...normalizeLedgerScope(input),
    refund_id: normalizeLedgerUuid(input.refund_id),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}

export function preparePaymentProviderRefundResult(input: PaymentProviderRefundResultInput) {
  const command = prepareRefundProcessing(input);
  assertPaymentProviderId(input.payment_provider_id);

  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  ) {
    throw new RangeError("Refund amount must be positive BIGINT centimes");
  }

  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency)) {
    throw new RangeError("Refund currency must contain three uppercase letters");
  }

  return {
    ...command,
    payment_id: normalizeLedgerUuid(input.payment_id),
    payment_provider_id: input.payment_provider_id,
    provider_transaction_reference: normalizeProviderReference(
      input.provider_transaction_reference,
    ),
    provider_refund_reference:
      input.provider_refund_reference === null
        ? null
        : normalizeProviderReference(input.provider_refund_reference),
    amount_minor: input.amount_minor,
    currency: input.currency,
  };
}

export function prepareRefundSubmission(input: RecordRefundSubmissionInput) {
  const command = preparePaymentProviderRefundResult(input);
  const reference = command.provider_refund_reference;

  if (reference === null) {
    throw new RangeError("Refund submission requires a provider refund reference");
  }

  return { ...command, provider_refund_reference: reference };
}

export function prepareRefundSucceeded(input: ConfirmRefundSucceededInput) {
  const command = prepareRefundSubmission(input);

  if (!(input.succeeded_at instanceof Date) || !Number.isFinite(input.succeeded_at.getTime())) {
    throw new RangeError("Refund success timestamp must be a valid Date");
  }

  return { ...command, succeeded_at: new Date(input.succeeded_at.getTime()) };
}

export function prepareRefundFailed(input: ConfirmRefundFailedInput) {
  const command = preparePaymentProviderRefundResult(input);
  const failureCode = refundFailureCodes.find((code) => code === input.failure_code);

  if (failureCode === undefined) {
    throw new RangeError("Unknown definitive refund failure code");
  }

  return { ...command, failure_code: failureCode };
}

export function assertManagedRefund(refund: Refund): asserts refund is ManagedRefund {
  if (
    refund.merchant_id === null ||
    refund.mode === null ||
    refund.currency === null ||
    refund.payment_provider_id === null ||
    refund.wallet_id === null ||
    refund.merchant_payment_provider_account_id === null ||
    refund.reservation_transaction_id === null
  ) {
    throw new RefundError("legacy_metadata_missing");
  }
}

export function assertRefundReasonCode(value: string | null): asserts value is RefundReasonCode {
  if (!refundReasonCodes.some((code) => code === value)) {
    throw new RefundError("legacy_metadata_missing");
  }
}

export function assertRefundPayment(
  refund: ManagedRefund,
  payment: Payment | undefined,
): asserts payment is RefundPayment {
  if (
    !payment ||
    payment.id !== refund.payment_id ||
    payment.merchant_id !== refund.merchant_id ||
    payment.mode !== refund.mode ||
    payment.currency !== refund.currency ||
    payment.payment_provider_id !== refund.payment_provider_id ||
    payment.wallet_id !== refund.wallet_id ||
    payment.merchant_payment_provider_account_id !== refund.merchant_payment_provider_account_id ||
    payment.provider_transaction_reference === null ||
    payment.capture_transaction_id === null ||
    !["succeeded", "partially_refunded", "refunded"].includes(payment.status)
  ) {
    throw new RefundError("payment_not_eligible");
  }
}

export function assertRefundResult(
  refund: ManagedRefund,
  payment: RefundPayment,
  input: ReturnType<typeof preparePaymentProviderRefundResult>,
): void {
  const referenceIsPinned =
    refund.provider_refund_reference !== null ||
    ["succeeded", "failed", "canceled"].includes(refund.status);

  if (
    input.refund_id !== refund.id ||
    input.merchant_id !== refund.merchant_id ||
    input.mode !== refund.mode ||
    input.payment_id !== refund.payment_id ||
    input.payment_provider_id !== refund.payment_provider_id ||
    input.provider_transaction_reference !== payment.provider_transaction_reference ||
    input.amount_minor !== refund.amount_minor ||
    input.currency !== refund.currency ||
    (referenceIsPinned && input.provider_refund_reference !== refund.provider_refund_reference)
  ) {
    throw new RefundOutcomeConflictError();
  }
}

export function refundProviderIdempotencyKey(refund: ManagedRefund): string {
  return `software:refund:${refund.mode}:${refund.id}`;
}
