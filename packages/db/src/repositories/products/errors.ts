const messages = {
  merchant_not_found: "Product merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure products in this mode",
  product_not_found: "Product does not exist in this context",
} as const;

export class ProductError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "ProductError";
  }
}
