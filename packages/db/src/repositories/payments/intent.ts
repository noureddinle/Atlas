import { createHash } from "node:crypto";
import {
  MAX_LEDGER_AMOUNT,
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import type { ClaimPaymentInput, CreatePaymentInput, PaymentScope } from "./types.js";

export function paymentIdempotencyKey(scope: PaymentScope, key: string): string {
  if (typeof key !== "string" || !/^[!-~]{1,255}$/.test(key))
    throw new RangeError(
      "Payment idempotency key must contain 1-255 printable non-space ASCII characters",
    );
  return `payment:${scope.merchant_id}:${scope.mode}:${key}`;
}
export function preparePaymentClaim(input: ClaimPaymentInput) {
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  return {
    ...normalizeLedgerScope(input),
    payment_id: normalizeLedgerUuid(input.payment_id),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };
}
export function preparePaymentIntent(input: CreatePaymentInput) {
  const scope = normalizeLedgerScope(input);

  if (input.currency !== "MAD") {
    throw new RangeError("Payment requests currently support MAD only");
  }

  if (
    typeof input.amount_minor !== "bigint" ||
    input.amount_minor <= 0n ||
    input.amount_minor > MAX_LEDGER_AMOUNT
  ) {
    throw new RangeError("Payment amount must be positive BIGINT centimes");
  }

  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);

  const intent = {
    ...scope,
    wallet_id: normalizeLedgerUuid(input.wallet_id),
    invoice_id: input.invoice_id === undefined ? null : normalizeLedgerUuid(input.invoice_id),
    ...(input.checkout_session_id === undefined
      ? {}
      : { checkout_session_id: normalizeLedgerUuid(input.checkout_session_id) }),
    amount_minor: input.amount_minor,
    currency: input.currency,
    payment_link_id:
      input.payment_link_id === undefined ? null : normalizeLedgerUuid(input.payment_link_id),
    customer_id: input.customer_id === undefined ? null : normalizeLedgerUuid(input.customer_id),
    idempotency_key: paymentIdempotencyKey(scope, input.idempotency_key),
    actor: normalizeLedgerActor(input.actor),
    ...(requestId === undefined ? {} : { request_id: requestId }),
  };

  const requestHash = createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        merchant_id: intent.merchant_id,
        mode: intent.mode,
        wallet_id: intent.wallet_id,
        amount_minor: intent.amount_minor.toString(),
        currency: intent.currency,
        payment_link_id: intent.payment_link_id,
        ...(intent.invoice_id === null ? {} : { invoice_id: intent.invoice_id }),
        ...(intent.checkout_session_id === undefined
          ? {}
          : { checkout_session_id: intent.checkout_session_id }),

        ...(intent.customer_id === null ? {} : { customer_id: intent.customer_id }),
      }),
    )
    .digest("hex");

  return { ...intent, request_hash: requestHash };
}
