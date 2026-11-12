const messages = {
  merchant_not_found: "Price merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure prices in this mode",
  product_not_found: "Price product does not exist in this context",
  product_inactive: "Cannot create or activate a price for an inactive product",
  plan_not_found: "Price plan does not exist for this product and context",
  plan_inactive: "Cannot create or activate a price for an inactive plan",
  price_not_found: "Price does not exist for this product and context",
} as const;

export class PriceError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PriceError";
  }
}
