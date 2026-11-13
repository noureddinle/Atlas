const messages = {
  invoice_not_payable: "Invoice must be issued and have a positive unpaid balance",
  collection_balance_changed: "Invoice balance changed; create a new checkout",
  payment_in_progress: "Invoice already has a payment that may still succeed",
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
  invalid_tax_configuration:
    "Manual tax amounts and modes cannot be combined with calculated tax selections",
  tax_rate_not_eligible: "Invoice tax rates must be active and belong to its merchant and mode",
  vat_status_unknown: "Configure the merchant VAT profile before calculating invoice tax",
  vat_not_registered: "Only VAT-registered merchants can select invoice tax rates",
  billing_snapshot_mismatch:
    "The issuer fiscal snapshot must match the merchant VAT profile at issuance",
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
