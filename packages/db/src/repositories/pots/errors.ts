const messages = {
  merchant_not_found: "Pot merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure pots",
  wallet_not_found: "Wallet does not exist for this merchant",
  wallet_not_eligible: "Wallet cannot perform this pot operation",
  payment_provider_not_eligible: "Wallet payment provider account is not available",
  pot_not_found: "Pot does not exist for this merchant",
  pot_closed: "Closed pots cannot be updated",
  pot_not_closable: "Only active or failed pots can be closed",
  pot_not_empty: "Pot must have zero balance before closing",
  unfinished_transfers: "Pot has unfinished transfers or payouts",
  not_closing: "Only a closing pot can receive a closure outcome",
  account_configuration: "Pot ledger account or balance cache is missing or inconsistent",
  not_openable: "Only opening pots can be claimed or recovered",
  not_confirmable: "Pot opening cannot receive a new provider result in its current state",
} as const;

export class PotError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PotError";
  }
}

export class PotOutcomeConflictError extends Error {
  constructor() {
    super("Payment provider result conflicts with the pot opening request or recorded outcome");
    this.name = "PotOutcomeConflictError";
  }
}
