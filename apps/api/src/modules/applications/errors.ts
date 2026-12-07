import { AccountApplicationError } from "@atlas/db";
import { AppError } from "@atlas/shared";

export function throwApplicationError(error: unknown): never {
  if (error instanceof AccountApplicationError) {
    switch (error.code) {
      case "merchant_not_found":
      case "application_not_found":
        throw new AppError("not_found", "Account application not found.");
      case "merchant_not_eligible":
        throw new AppError(
          "forbidden",
          "Only an approved merchant that is not suspended can apply for an account.",
        );
      case "merchant_details_incomplete":
        throw new AppError("conflict", "The merchant's legal identity is incomplete.");
      case "application_open":
        throw new AppError("conflict", "An account application is already open.");
      case "main_account_opening_exists":
        throw new AppError("conflict", "A Main account opening is already in progress or active.");
      case "not_draft":
        throw new AppError("conflict", "Only a draft application can be changed or submitted.");
      case "verification_required":
        throw new AppError(
          "conflict",
          "A verified merchant identity with the partner is required before submitting.",
        );
      case "provider_not_eligible":
        throw new AppError("service_unavailable", "Account applications are unavailable.");
      case "not_processable":
        throw new AppError("conflict", "The application cannot be processed in its current state.");
    }
  }

  throw error;
}
