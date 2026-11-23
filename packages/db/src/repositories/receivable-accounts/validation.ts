import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { PaymentProviderReceivableScope } from "./types.js";

export function normalizePaymentProviderReceivableScope(
  input: PaymentProviderReceivableScope,
): PaymentProviderReceivableScope {
  assertPaymentProviderId(input.payment_provider_id);
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Receivable currency must contain three uppercase letters");
  return {
    payment_provider_id: input.payment_provider_id,
    currency: input.currency,
  };
}

export function paymentProviderReceivableCode(scope: PaymentProviderReceivableScope): string {
  // Durable account namespace: renaming it would allocate a different ledger account.
  return `partner:${scope.payment_provider_id}:receivable:${scope.currency}`;
}

export function isPaymentProviderReceivableCode(
  scope: PaymentProviderReceivableScope,
  code: string,
): boolean {
  return code === paymentProviderReceivableCode(scope);
}
