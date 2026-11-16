export class VerificationCaseConflictError extends Error {
  constructor() {
    super("Verification case reference conflicts with an existing case");
    this.name = "VerificationCaseConflictError";
  }
}
