const messages = {
  legacy_receivable_account: "New postings cannot use a historical pooled receivable account",
  legacy_safeguard_account: "New postings cannot use a historical pooled safeguarding account",
  payment_provider_context_mismatch:
    "Safeguarding payment provider does not match the journal context",
  merchant_not_found: "Ledger merchant does not exist",
  account_not_found: "A ledger account does not exist",
  account_context_mismatch: "Ledger account ownership, mode or currency does not match",
  balance_cache_missing: "A ledger balance cache is missing despite existing history",
  balance_cache_invalid: "A protected ledger account has an invalid opening balance",
  insufficient_balance: "Ledger posting would cause insufficient balance",
  balance_range_exceeded: "Ledger balance would exceed the BIGINT range",
  business_reference_mismatch: "Ledger business reference does not match the posting context",
  original_not_found: "Original ledger transaction does not exist in this context",
} as const;

export class LedgerPostingError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "LedgerPostingError";
  }
}

export class LedgerIdempotencyConflictError extends Error {
  constructor() {
    super("Ledger idempotency key was already used for a different posting");
    this.name = "LedgerIdempotencyConflictError";
  }
}

export class LedgerReversalConflictError extends Error {
  constructor() {
    super("Ledger transaction already has a direct reversal");
    this.name = "LedgerReversalConflictError";
  }
}
