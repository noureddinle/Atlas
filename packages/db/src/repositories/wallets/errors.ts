export class WalletPaymentProviderConflictError extends Error {
  constructor() {
    super("The wallet is already assigned to a different safeguarding payment provider");
    this.name = "WalletPaymentProviderConflictError";
  }
}

export class WalletLimitConfigurationError extends Error {
  constructor() {
    super("Wallet tier limits are missing or invalid");
    this.name = "WalletLimitConfigurationError";
  }
}
