export class PartnerReceivableError extends Error {
  constructor(
    readonly code:
      | "partner_not_found"
      | "partner_inactive"
      | "account_configuration"
      | "balance_cache_missing",
  ) {
    super(
      {
        partner_not_found: "Receivable partner does not exist",
        partner_inactive: "Cannot provision a new account for an inactive partner",
        account_configuration: "Receivable account configuration is inconsistent",
        balance_cache_missing: "Receivable account balance cache is missing",
      }[code],
    );
    this.name = "PartnerReceivableError";
  }
}
