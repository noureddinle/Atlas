export class BankVerificationConflictError extends Error {
  constructor() {
    super("Partner bank verification reference conflicts with another attempt");
    this.name = "BankVerificationConflictError";
  }
}
