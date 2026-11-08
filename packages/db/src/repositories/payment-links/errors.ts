const messages = {
  merchant_not_found: "Payment link merchant does not exist",
  merchant_not_eligible: "Merchant cannot create payment links in this mode",
  slug_taken: "Payment link slug is already in use",
  link_not_found: "Payment link does not exist in this context",
  link_expired: "Payment link has expired and cannot be reactivated",
  expiry_in_past: "Payment link expiry must be in the future",
} as const;

export class PaymentLinkError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PaymentLinkError";
  }
}
