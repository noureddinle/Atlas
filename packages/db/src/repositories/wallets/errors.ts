export class WalletPartnerConflictError extends Error {
  constructor() {
    super("The wallet is already assigned to a different safeguarding partner");
    this.name = "WalletPartnerConflictError";
  }
}

export class WalletLimitConfigurationError extends Error {
  constructor() {
    super("Wallet tier limits are missing or invalid");
    this.name = "WalletLimitConfigurationError";
  }
}
