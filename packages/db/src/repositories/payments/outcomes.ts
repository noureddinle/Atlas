import { assertAcquirerId } from "../acquirers/validation.js";
import { MAX_LEDGER_AMOUNT } from "../ledger/validation.js";
import { PaymentError, PaymentOutcomeConflictError } from "./errors.js";
import { preparePaymentClaim } from "./intent.js";
import type { PartnerPaymentOutcomeInput, Payment } from "./types.js";

export const paymentFailureCodes = [
  "declined",
  "insufficient_funds",
  "authentication_failed",
  "expired",
  "provider_rejected",
] as const;
export const paymentCancellationCodes = ["customer_canceled", "provider_canceled"] as const;
export function preparePaymentOutcome(input: PartnerPaymentOutcomeInput) {
  const command = preparePaymentClaim(input);
  assertAcquirerId(input.acquirer_id);
  for (const value of [input.order_ref, input.acquirer_txn_id]) {
    if (value !== null && (typeof value !== "string" || !/^[!-~]{1,255}$/.test(value)))
      throw new RangeError("Invalid normalized partner reference");
  }
  if (typeof input.order_ref !== "string")
    throw new RangeError("Partner outcome must identify the original order");
  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  )
    throw new RangeError("Partner amount must be positive BIGINT centimes");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Invalid partner outcome currency");
  if (input.source !== "acquirer_callback" && input.source !== "reconciliation")
    throw new RangeError("Only normalized authenticated partner sources may confirm a payment");
  return {
    ...command,
    acquirer_id: input.acquirer_id,
    order_ref: input.order_ref,
    acquirer_txn_id: input.acquirer_txn_id,
    amount_minor: input.amount_minor,
    currency: input.currency,
    source: input.source,
  };
}
export function assertPaymentOutcome(
  payment: Payment,
  command: ReturnType<typeof preparePaymentOutcome>,
): void {
  if (payment.wallet_id === null || payment.merchant_acquirer_account_id === null)
    throw new PaymentError("legacy_metadata_missing");
  if (
    payment.acquirer_id !== command.acquirer_id ||
    payment.order_ref !== command.order_ref ||
    payment.amount_minor !== command.amount_minor ||
    payment.currency !== command.currency ||
    (payment.acquirer_txn_id !== null && payment.acquirer_txn_id !== command.acquirer_txn_id)
  )
    throw new PaymentOutcomeConflictError();
}
