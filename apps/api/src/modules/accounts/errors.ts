import { PotError, PotOutcomeConflictError } from "@atlas/db";
import { AppError } from "@atlas/shared";

export function throwAccountError(error: unknown): never {
  if (error instanceof PotError) {
    switch (error.code) {
      case "merchant_not_found":
      case "wallet_not_found":
      case "pot_not_found":
        throw new AppError("not_found", "Account not found.");
      case "merchant_not_eligible":
        throw new AppError("forbidden", "The merchant cannot manage accounts.");
      case "wallet_not_eligible":
        throw new AppError("conflict", "The Main account cannot open or change pots now.");
      case "payment_provider_not_eligible":
        throw new AppError("conflict", "The partner account is unavailable.");
      case "pot_closed":
        throw new AppError("conflict", "Closed pot accounts cannot be changed.");
      case "pot_not_closable":
        throw new AppError("conflict", "Only active or failed pot accounts can be closed.");
      case "pot_not_empty":
        throw new AppError("conflict", "The pot account must be empty before closing.");
      case "unfinished_transfers":
        throw new AppError("conflict", "The pot account has unfinished transfers or payouts.");
      case "not_openable":
      case "not_confirmable":
      case "not_closing":
        throw new AppError(
          "conflict",
          "This account operation is unavailable in its current state.",
        );
      case "account_configuration":
        throw new AppError("service_unavailable", "Account processing is unavailable.");
    }
  }

  if (error instanceof PotOutcomeConflictError) {
    throw new AppError("service_unavailable", "Account processing requires review.");
  }

  throw error;
}
