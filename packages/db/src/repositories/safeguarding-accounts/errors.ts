export class PaymentProviderSafeguardError extends Error {
  constructor(
    readonly code:
      | "payment_provider_not_found"
      | "payment_provider_inactive"
      | "account_configuration"
      | "balance_cache_missing",
  ) {
    super(
      {
        payment_provider_not_found: "Safeguarding payment provider does not exist",
        payment_provider_inactive:
          "Cannot provision a new account for an inactive payment provider",
        account_configuration: "Safeguarding account configuration is inconsistent",
        balance_cache_missing: "Safeguarding account balance cache is missing",
      }[code],
    );
    this.name = "PaymentProviderSafeguardError";
  }
}
