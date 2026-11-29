import { RecipientError } from "@atlas/db";
import { AppError } from "@atlas/shared";

export function throwRecipientError(error: unknown): never {
  if (error instanceof RecipientError) {
    switch (error.code) {
      case "merchant_not_found":
      case "recipient_not_found":
        throw new AppError("not_found", "Recipient not found.");
      case "recipient_not_pending":
        throw new AppError("conflict", "Only a recipient awaiting confirmation can be confirmed.");
      case "recipient_disabled":
        throw new AppError("conflict", "Disabled recipients cannot be changed.");
      case "challenge_invalid":
        throw new AppError(
          "conflict",
          "The confirmation challenge is invalid, expired or already used. Request a new one.",
        );
    }
  }

  throw error;
}
