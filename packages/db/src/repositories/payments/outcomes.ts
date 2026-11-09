import { MAX_LEDGER_AMOUNT } from "../ledger/validation.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { PaymentError, PaymentOutcomeConflictError } from "./errors.js";
import { preparePaymentClaim } from "./intent.js";
import type { Payment, ProviderPaymentOutcomeInput } from "./types.js";

export const paymentFailureCodes = [
  "declined",
  "insufficient_funds",
  "authentication_failed",
  "expired",
  "provider_rejected",
] as const;
export const paymentCancellationCodes = ["customer_canceled", "provider_canceled"] as const;
export function preparePaymentOutcome(input: ProviderPaymentOutcomeInput) {
  const command = preparePaymentClaim(input);
  assertPaymentProviderId(input.payment_provider_id);
  for (const value of [input.order_ref, input.provider_transaction_reference]) {
    if (value !== null && (typeof value !== "string" || !/^[!-~]{1,255}$/.test(value)))
      throw new RangeError("Invalid normalized payment provider reference");
  }
  if (typeof input.order_ref !== "string")
    throw new RangeError("Payment provider outcome must identify the original order");
  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  )
    throw new RangeError("Payment provider amount must be positive BIGINT centimes");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Invalid payment provider outcome currency");
  if (input.source !== "payment_provider_callback" && input.source !== "reconciliation")
    throw new RangeError(
      "Only normalized authenticated payment provider sources may confirm a payment",
    );
  return {
    ...command,
    payment_provider_id: input.payment_provider_id,
    order_ref: input.order_ref,
    provider_transaction_reference: input.provider_transaction_reference,
    amount_minor: input.amount_minor,
    currency: input.currency,
    source: input.source,
  };
}
export function assertPaymentOutcome(
  payment: Payment,
  command: ReturnType<typeof preparePaymentOutcome>,
): void {
  if (payment.wallet_id === null || payment.merchant_payment_provider_account_id === null)
    throw new PaymentError("legacy_metadata_missing");
  if (
    payment.payment_provider_id !== command.payment_provider_id ||
    payment.order_ref !== command.order_ref ||
    payment.amount_minor !== command.amount_minor ||
    payment.currency !== command.currency ||
    (payment.provider_transaction_reference !== null &&
      payment.provider_transaction_reference !== command.provider_transaction_reference)
  )
    throw new PaymentOutcomeConflictError();
}
