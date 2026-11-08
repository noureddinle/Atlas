const messages = {
  callback_not_found: "Callback does not exist or is not in the expected state",
  payment_mismatch: "Payment does not exist or belongs to a different acquirer",
} as const;

export class AcquirerCallbackError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "AcquirerCallbackError";
  }
}
