export class PartnerSafeguardError extends Error {
  constructor(
    readonly code:
      | "partner_not_found"
      | "partner_inactive"
      | "account_configuration"
      | "balance_cache_missing",
  ) {
    super(
      {
        partner_not_found: "Safeguarding partner does not exist",
        partner_inactive: "Cannot provision a new account for an inactive partner",
        account_configuration: "Safeguarding account configuration is inconsistent",
        balance_cache_missing: "Safeguarding account balance cache is missing",
      }[code],
    );
    this.name = "PartnerSafeguardError";
  }
}
