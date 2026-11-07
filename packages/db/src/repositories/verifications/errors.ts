export class VerificationConflictError extends Error {
  constructor() {
    super("Partner verification reference conflicts with another attempt");
    this.name = "VerificationConflictError";
  }
}
