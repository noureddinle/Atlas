import {
  AccountApplicationError,
  AccountApplicationOutcomeConflictError,
  MainAccountOpeningError,
  MainAccountOpeningOutcomeConflictError,
} from "@atlas/db";

export class AccountOnboardingProcessingError extends Error {
  constructor(readonly code: "result_binding_mismatch" | "recovery_pending") {
    super("Account onboarding requires recovery or review.");
    this.name = "AccountOnboardingProcessingError";
  }
}

export function describeOnboardingFailure(error: unknown) {
  if (error instanceof AccountOnboardingProcessingError) {
    return { permanent: error.code !== "recovery_pending", code: `onboarding_${error.code}` };
  }
  if (
    error instanceof AccountApplicationOutcomeConflictError ||
    error instanceof MainAccountOpeningOutcomeConflictError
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
  if (error instanceof MainAccountOpeningError) {
    return { permanent: true, code: `main_account_opening_${error.code}` };
  }
  return undefined;
}
