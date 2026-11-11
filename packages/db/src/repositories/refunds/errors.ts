const messages = {
  merchant_not_found: "Refund merchant does not exist",
  payment_not_eligible: "Refund requires a managed, fully settled captured payment in this context",
  refund_not_found: "Refund does not exist in this context",
  legacy_refunds_require_review: "Historical refunds need reconciliation before new requests",
  refund_amount_exceeded: "Refund requests exceed the original payment principal",
  wallet_not_eligible: "Wallet cannot request or submit a refund",
  payment_provider_not_eligible: "Original payment provider account is not available",
  account_configuration: "Refund ledger accounts are missing or inconsistent",
  legacy_metadata_missing: "Historical refund has no managed reservation metadata",
  not_cancelable: "Only an unsent requested refund may be canceled",
  not_processable: "Refund must be an unsent request or an already claimed refund",
  not_confirmable: "Only a claimed processing or pending refund may receive a new outcome",
  safeguard_not_ready:
    "Payment provider safeguarding account is missing or cannot cover the refund principal",
} as const;

export class RefundError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "RefundError";
  }
}

export class RefundIdempotencyConflictError extends Error {
  constructor() {
    super("Refund idempotency key was already used for a different request");
    this.name = "RefundIdempotencyConflictError";
  }
}

export class RefundOutcomeConflictError extends Error {
  constructor() {
    super("Payment provider result conflicts with refund intent or its recorded outcome");
    this.name = "RefundOutcomeConflictError";
  }
}
