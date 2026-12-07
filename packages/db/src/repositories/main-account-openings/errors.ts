const messages = {
  merchant_not_found: "Main account opening merchant does not exist",
  merchant_not_eligible: "Merchant cannot open a Main account",
  main_account_opening_not_found: "Main account opening does not exist for this merchant",
  not_openable: "Only a pending Main account opening can be claimed or confirmed",
  wallet_conflict: "An existing wallet cannot become this opening's Main account",
  verification_required: "A verified merchant identity with the partner is required",
  limits_invalid: "Main account opening limit profile is missing or invalid",
} as const;

export class MainAccountOpeningError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "MainAccountOpeningError";
  }
}

export class MainAccountOpeningOutcomeConflictError extends Error {
  constructor() {
    super("Partner result conflicts with the Main account opening or recorded outcome");
    this.name = "MainAccountOpeningOutcomeConflictError";
  }
}
