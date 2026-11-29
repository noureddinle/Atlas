import {
  AccountApplicationError,
  AccountApplicationOutcomeConflictError,
  BusinessAccountError,
  BusinessAccountOutcomeConflictError,
} from "@atlas/db";

export class BusinessOnboardingProcessingError extends Error {
  constructor(readonly code: "result_binding_mismatch" | "recovery_pending") {
    super("Business onboarding requires recovery or review.");
    this.name = "BusinessOnboardingProcessingError";
  }
}

export function describeOnboardingFailure(error: unknown) {
  if (error instanceof BusinessOnboardingProcessingError) {
    return { permanent: error.code !== "recovery_pending", code: `onboarding_${error.code}` };
  }
  if (
    error instanceof AccountApplicationOutcomeConflictError ||
    error instanceof BusinessAccountOutcomeConflictError
  ) {
    return { permanent: true, code: "onboarding_outcome_conflict" };
  }
  if (error instanceof RangeError) {
    return { permanent: true, code: "onboarding_invalid_data" };
  }
  // Repository refusals describe state that retries cannot change; they need review.
  if (error instanceof AccountApplicationError) {
    return { permanent: true, code: `account_application_${error.code}` };
  }
  if (error instanceof BusinessAccountError) {
    return { permanent: true, code: `business_account_${error.code}` };
  }
  return undefined;
}
