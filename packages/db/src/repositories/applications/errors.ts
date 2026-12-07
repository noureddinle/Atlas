const messages = {
  merchant_not_found: "Application merchant does not exist",
  merchant_not_eligible: "Only an approved merchant that is not suspended can apply",
  merchant_details_incomplete: "Merchant legal identity is incomplete",
  application_not_found: "Account application does not exist for this merchant",
  application_open: "The merchant already has an open account application",
  main_account_opening_exists:
    "The merchant already has a Main account opening in progress or active",
  not_draft: "Only a draft application can be changed or submitted",
  provider_not_eligible: "The partner is inactive or unavailable",
  verification_required: "A verified merchant identity with the partner is required",
  not_processable: "The application has no partner request to process",
} as const;

export class AccountApplicationError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "AccountApplicationError";
  }
}

export class AccountApplicationOutcomeConflictError extends Error {
  constructor() {
    super("Partner result conflicts with the application or its recorded decision");
    this.name = "AccountApplicationOutcomeConflictError";
  }
}
