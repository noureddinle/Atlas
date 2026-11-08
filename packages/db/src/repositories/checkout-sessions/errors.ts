const messages = {
  merchant_not_found: "Checkout merchant does not exist",
  merchant_not_eligible: "Merchant cannot create checkout sessions in this mode",
  payment_link_not_eligible:
    "Payment link is inactive, expired, mismatched or has a different amount",
  token_conflict: "Checkout token digest is already in use",
  session_not_found: "Checkout session does not exist in this context",
  session_not_open: "Checkout session is already completed, expired or canceled",
  session_expired: "Checkout session has expired",
  payment_in_progress: "Checkout session already has a payment that may still succeed",
  payment_already_attached: "Payment is already attached to another checkout session",
  payment_mismatch: "Payment does not match the checkout session's merchant, mode, amount or link",
  payment_not_succeeded: "Checkout session payment has not succeeded",
} as const;

export class CheckoutSessionError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "CheckoutSessionError";
  }
}
