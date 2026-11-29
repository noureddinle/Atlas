const messages = {
  merchant_not_found: "Business account merchant does not exist",
  merchant_not_eligible: "Merchant cannot open a business account",
  business_account_not_found: "Business account does not exist for this merchant",
  not_openable: "Only an opening business account can be claimed or confirmed",
  wallet_conflict: "An existing wallet cannot become this business account's Main account",
  verification_required: "A verified merchant identity with the partner is required",
  limits_invalid: "Business account limit profile is missing or invalid",
} as const;

export class BusinessAccountError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "BusinessAccountError";
  }
}

export class BusinessAccountOutcomeConflictError extends Error {
  constructor() {
    super("Partner result conflicts with the business account opening or recorded outcome");
    this.name = "BusinessAccountOutcomeConflictError";
  }
}
