const messages = {
  merchant_not_found: "Plan merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure plans in this mode",
  product_not_found: "Plan product does not exist in this context",
  product_inactive: "Cannot create or activate a plan for an inactive product",
  plan_not_found: "Plan does not exist in this context",
} as const;

export class PlanError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PlanError";
  }
}
