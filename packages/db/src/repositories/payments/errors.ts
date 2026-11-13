const messages = {
  invoice_not_eligible: "Payment requires a matching payable invoice checkout",
  not_confirmable: "Only a claimed pending payment may receive a new outcome",
  account_configuration: "Payment wallet ledger accounts or balances are inconsistent",
  wallet_balance_limit: "Incoming payment admission exceeds wallet balance capacity",
  monthly_incoming_limit: "Incoming payment admission exceeds monthly gross incoming capacity",
  receivable_not_ready:
    "Payment provider receivable account is not provisioned or its balance is invalid",
  merchant_not_found: "Payment merchant does not exist",
  payment_not_found: "Payment does not exist in this context",
  wallet_not_eligible: "Wallet cannot accept a new payment",
  payment_provider_not_eligible: "Wallet payment provider account is not available",
  verification_required: "Current payment provider verification does not support the wallet tier",
  limits_invalid: "Payment limits are missing or invalid",
  single_transaction_limit: "Payment exceeds the configured single-transaction limit",
  payment_link_not_eligible: "Payment link is inactive, expired or mismatched",
  legacy_metadata_missing: "Historical payment has no managed request/routing metadata",
  not_processable: "Only an unsubmitted created payment can be claimed",
  customer_not_eligible: "Customer is unavailable in this merchant and mode",
} as const;
export class PaymentError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PaymentError";
  }
}
export class PaymentIdempotencyConflictError extends Error {
  constructor() {
    super("Payment idempotency key was already used for a different request");
    this.name = "PaymentIdempotencyConflictError";
  }
}

export class PaymentOutcomeConflictError extends Error {
  constructor() {
    super("Payment provider result conflicts with payment intent or its recorded outcome");
    this.name = "PaymentOutcomeConflictError";
  }
}
