const messages = {
  callback_not_found: "Callback does not exist or is not in the expected state",
  payment_mismatch: "Payment does not exist or belongs to a different payment provider",
} as const;

export class PaymentProviderCallbackError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PaymentProviderCallbackError";
  }
}
