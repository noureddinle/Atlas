const messages = {
  merchant_not_found: "Pot merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure pots",
  wallet_not_found: "Wallet does not exist for this merchant",
  wallet_not_eligible: "Wallet cannot perform this pot operation",
  payment_provider_not_eligible:
    "Wallet payment provider account is not available",
  pot_not_found: "Pot does not exist for this merchant",
  pot_closed: "Closed pots cannot be updated",
  pot_not_closable: "Only active or failed pots can be closed",
  pot_not_empty: "Pot must have zero balance before closing",
  unfinished_transfers: "Pot has unfinished transfers",
  account_configuration:
    "Pot ledger account or balance cache is missing or inconsistent",
} as const;

export class PotError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PotError";
  }
}