import {
  LedgerIdempotencyConflictError,
  LedgerPostingError,
  LedgerReversalConflictError,
  PayoutError,
  PayoutIdempotencyConflictError,
} from "@atlas/db";
import { AppError } from "@atlas/shared";

export function throwPayoutError(error: unknown): never {
  if (error instanceof PayoutIdempotencyConflictError) {
    throw new AppError(
      "idempotency_conflict",
      "Idempotency-Key was used for another payout intent.",
    );
  }
  if (error instanceof PayoutError) {
    switch (error.code) {
      case "merchant_not_found":
      case "payout_not_found":
        throw new AppError("not_found", "Payout resource not found.");
      case "verification_required":
        throw new AppError("forbidden", "Merchant verification is required for this wallet.");
      case "wallet_not_eligible":
        throw new AppError("conflict", "The wallet cannot request a payout.");
      case "account_not_eligible":
        throw new AppError("conflict", "The bank account is not eligible for this provider.");
      case "payment_provider_not_eligible":
        throw new AppError("conflict", "The wallet's payment provider account is unavailable.");
      case "single_transaction_limit":
        throw new AppError("conflict", "The payout amount plus fee exceeds the transaction limit.");
      case "earmarks_protected":
        throw new AppError(
          "conflict",
          "The payout amount plus Atlas fee exceeds the balance available after earmarks.",
        );
      case "not_cancelable":
        throw new AppError("conflict", "Only an unsent requested payout can be canceled.");
      case "legacy_metadata_missing":
        throw new AppError("conflict", "This historical payout requires an accounting review.");
      case "not_processable":
      case "safeguard_not_ready":
      case "limits_invalid":
      case "account_configuration":
        throw new AppError("service_unavailable", "Payout processing is unavailable.");
    }
  }
  if (error instanceof LedgerPostingError) {
    if (error.code === "insufficient_balance")
      throw new AppError("conflict", "Insufficient available wallet balance.");
    throw new AppError("service_unavailable", "Payout accounting is unavailable.");
  }
  if (
    error instanceof LedgerIdempotencyConflictError ||
    error instanceof LedgerReversalConflictError
  ) {
    throw new AppError("service_unavailable", "Payout accounting requires review.");
  }
  throw error;
}
