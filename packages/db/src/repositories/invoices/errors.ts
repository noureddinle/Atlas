const messages = {
  merchant_not_found: "Invoice merchant does not exist",
  merchant_not_eligible: "Merchant cannot create or issue invoices in this mode",
  customer_not_eligible: "Invoice customer is unavailable in this context",
  invoice_not_found: "Invoice does not exist in this context",
  invoice_conflict: "Invoice ID, number or subscription period is already in use",
  invoice_not_draft: "Invoice contents require a draft invoice",
  invoice_not_issuable: "Invoice requires a number, billing snapshot and line items before issue",
  invalid_due_date: "Invoice due date must not precede its issue time",
  invoice_not_voidable: "Invoice cannot be voided in its current state",
  invoice_not_collectible: "Only an open invoice can become uncollectible",
  price_not_eligible: "Invoice price does not exist in this currency and context",
  invalid_totals: "Invoice totals exceed supported bounds or conflict with its lines",
  subscription_not_billable: "Subscription is unavailable or its billing period has changed",
  subscription_terms_mismatch: "Invoice lines must preserve the subscription price and quantity",
  payment_not_eligible: "Invoice receipt requires a matching unrefunded managed capture",
  payment_conflict: "Payment was already recorded against a different invoice",
} as const;

export class InvoiceError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "InvoiceError";
  }
}
