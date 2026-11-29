import { RecipientVerificationConflictError } from "@atlas/db";

export class VerificationProcessingError extends Error {
  constructor(
    readonly code:
      | "verification_not_found"
      | "verification_unavailable"
      | "legacy_metadata_missing"
      | "result_binding_mismatch"
      | "result_conflict"
      | "recovery_pending",
  ) {
    super("Bank verification processing requires recovery or review.");
    this.name = "VerificationProcessingError";
  }
}
export function describeVerificationFailure(error: unknown) {
  if (error instanceof RecipientVerificationConflictError) {
    return { permanent: true, code: "verification_reference_conflict" };
  }
  if (error instanceof VerificationProcessingError) {
    return {
      permanent: error.code !== "verification_unavailable" && error.code !== "recovery_pending",
      code: `verification_${error.code}`,
    };
  }
  return undefined;
}
