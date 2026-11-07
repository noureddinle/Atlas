export class LedgerAccountConfigurationError extends Error {
  constructor(readonly reason: "inconsistent_accounts" | "missing_balance_cache") {
    super(
      reason === "missing_balance_cache"
        ? "A ledger account with existing entries is missing its balance cache"
        : "Wallet ledger account configuration is inconsistent",
    );
    this.name = "LedgerAccountConfigurationError";
  }
}
