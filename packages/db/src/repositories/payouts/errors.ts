const messages = {
  not_processable: "Payout must be an eligible unsent request or an already claimed transfer",
  safeguard_not_ready:
    "Payment provider safeguarding account is missing or cannot cover the principal",
  merchant_not_found: "Payout merchant does not exist",
  merchant_not_eligible: "Payouts require an approved merchant that is not suspended",
  payout_not_found: "Payout does not exist in this context",
  source_account_not_found: "Payout source account does not exist for this merchant",
  wallet_not_eligible: "Wallet cannot request a payout",
  source_account_not_eligible: "Payout source pot account is not active",
  payment_provider_not_eligible: "Wallet payment provider account is not available",
  verification_required: "Current payment provider verification does not support the wallet tier",
  recipient_not_found: "Payout recipient does not exist for this merchant",
  recipient_not_eligible: "Payout recipient is not an active confirmed recipient",
  limits_invalid: "Payout limits are missing or invalid",
  single_transaction_limit: "Payout total exceeds the configured single-transaction limit",
  account_configuration: "Payout ledger accounts are missing or inconsistent",
  legacy_metadata_missing: "Historical payout has no managed reservation metadata",
  not_cancelable: "Only an unsent requested payout can be canceled",
  earmarks_protected: "Payout principal plus fees exceed the unearmarked Main account balance",
} as const;

export class PayoutError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PayoutError";
  }
}

export class PayoutIdempotencyConflictError extends Error {
  constructor() {
    super("Payout idempotency key was already used for a different request");
    this.name = "PayoutIdempotencyConflictError";
  }
}

export class PayoutOutcomeConflictError extends Error {
  constructor() {
    super("Payment provider result conflicts with payout intent or its recorded outcome");
    this.name = "PayoutOutcomeConflictError";
  }
}
