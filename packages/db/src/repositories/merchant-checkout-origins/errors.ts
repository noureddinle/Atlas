const messages = {
  merchant_not_found: "Checkout origin merchant does not exist",
  merchant_not_eligible: "Merchant cannot activate checkout origins in this mode",
  origin_not_found: "Checkout origin does not exist in this context",
  origin_conflict: "Checkout origin already exists in this context",
} as const;

export class MerchantCheckoutOriginError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "MerchantCheckoutOriginError";
  }
}