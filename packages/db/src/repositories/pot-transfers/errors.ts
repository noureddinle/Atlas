const messages = {
  merchant_not_found: "Pot transfer merchant does not exist",
  merchant_not_eligible: "Merchant cannot request pot transfers",
  account_not_found: "Transfer account does not exist for this merchant",
  route_not_supported:
    "Transfers move money between a Main account and its pots, or between two of its pots",
  pot_not_found: "Pot does not exist for this merchant",
  pot_not_eligible: "Pot is not active or ready for transfers",
  pot_transfer_not_found: "Pot transfer does not exist in this context",
  wallet_not_eligible: "Wallet cannot request or submit a pot transfer",
  payment_provider_not_eligible: "Wallet payment provider account is not available",
  limits_invalid: "Pot transfer limits are missing or invalid",
  single_transaction_limit: "Pot transfer exceeds the configured single-transaction limit",
  account_configuration:
    "Pot transfer ledger accounts or balance caches are missing or inconsistent",
  earmarks_protected: "Transfer exceeds the unearmarked Main account balance",
  not_cancelable: "Only an unsent pending pot transfer can be canceled",
  not_processable: "Pot transfer must be pending or already claimed for processing",
  not_confirmable: "Pot transfer cannot receive a new outcome in its current state",
  source_earmark_not_found: "Source earmark does not exist for this merchant",
  source_earmark_not_eligible: "Source earmark cannot be converted by this transfer",
  source_earmark_in_use: "Source earmark already has an unfinished or successful conversion",
} as const;

export class PotTransferError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PotTransferError";
  }
}

export class PotTransferIdempotencyConflictError extends Error {
  constructor() {
    super("Pot transfer idempotency key was already used for a different request");
    this.name = "PotTransferIdempotencyConflictError";
  }
}

export class PotTransferOutcomeConflictError extends Error {
  constructor() {
    super("Payment provider result conflicts with the pot transfer intent or recorded outcome");
    this.name = "PotTransferOutcomeConflictError";
  }
}
