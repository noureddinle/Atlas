import { EarmarkError } from "@atlas/db";
import { AppError } from "@atlas/shared";

export function throwEarmarkError(error: unknown): never {
  if (error instanceof EarmarkError) {
    switch (error.code) {
      case "merchant_not_found":
      case "wallet_not_found":
      case "earmark_not_found":
        throw new AppError("not_found", "Earmark resource not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "The merchant cannot manage earmarks.");

      case "wallet_not_eligible":
        throw new AppError("conflict", "The wallet cannot manage earmarks.");

      case "earmark_archived":
        throw new AppError("conflict", "Archived earmarks cannot be updated.");
      
      case "earmark_converting":
        throw new AppError(
          "conflict",
          "This earmark has an unfinished pot conversion.",
        );
    }
  }

  throw error;
}