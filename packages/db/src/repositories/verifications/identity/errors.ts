export class VerificationConflictError extends Error {
  constructor() {
    super("Payment provider verification reference conflicts with another attempt");
    this.name = "VerificationConflictError";
  }
}
