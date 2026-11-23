import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { PaymentProviderSafeguardScope } from "./types.js";

export function normalizePaymentProviderSafeguardScope(
  input: PaymentProviderSafeguardScope,
): PaymentProviderSafeguardScope {
  assertPaymentProviderId(input.payment_provider_id);
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Safeguarding currency must contain three uppercase letters");
  return {
    payment_provider_id: input.payment_provider_id,
    currency: input.currency,
  };
}

export function paymentProviderSafeguardCode(scope: PaymentProviderSafeguardScope): string {
  // Durable account namespace: renaming it would allocate a different ledger account.
  return `partner:${scope.payment_provider_id}:safeguard:${scope.currency}`;
}

export function isPaymentProviderSafeguardCode(
  scope: PaymentProviderSafeguardScope,
  code: string,
): boolean {
  return code === paymentProviderSafeguardCode(scope);
}
