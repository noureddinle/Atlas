import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { PaymentProviderReceivableScope } from "./types.js";

export function normalizePaymentProviderReceivableScope(
  input: PaymentProviderReceivableScope,
): PaymentProviderReceivableScope {
  assertPaymentProviderId(input.payment_provider_id);
  if (input.mode !== "test" && input.mode !== "live")
    throw new RangeError("Unknown receivable mode");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Receivable currency must contain three uppercase letters");
  return {
    payment_provider_id: input.payment_provider_id,
    mode: input.mode,
    currency: input.currency,
  };
}

export function paymentProviderReceivableCode(scope: PaymentProviderReceivableScope): string {
  // Durable account namespace: renaming it would allocate a different ledger account.
  return `partner:${scope.payment_provider_id}:receivable:${scope.mode}:${scope.currency}`;
}
