export class RecipientVerificationConflictError extends Error {
  constructor() {
    super("Payment provider bank verification reference conflicts with another attempt");
    this.name = "RecipientVerificationConflictError";
  }
}
