import {
  LedgerIdempotencyConflictError,
  LedgerPostingError,
  LedgerReversalConflictError,
  PotTransferError,
  PotTransferIdempotencyConflictError,
  PotTransferOutcomeConflictError,
} from "@atlas/db";
import { AppError } from "@atlas/shared";

export function throwTransferError(error: unknown): never {
  if (error instanceof PotTransferIdempotencyConflictError) {
    throw new AppError(
      "idempotency_conflict",
      "Idempotency-Key was used for another transfer intent.",
    );
  }

  if (error instanceof PotTransferError) {
    switch (error.code) {
      case "merchant_not_found":
      case "account_not_found":
      case "pot_not_found":
      case "pot_transfer_not_found":
        throw new AppError("not_found", "Transfer account or transfer not found.");
      case "merchant_not_eligible":
        throw new AppError("forbidden", "The merchant cannot move money between accounts.");
      case "route_not_supported":
        throw new AppError(
          "validation_error",
          "Transfers move money between a Main account and its pots, or between two of its pots.",
        );
      case "wallet_not_eligible":
        throw new AppError("conflict", "The Main account cannot move money now.");
      case "payment_provider_not_eligible":
        throw new AppError("conflict", "The partner account is unavailable.");
      case "pot_not_eligible":
        throw new AppError("conflict", "A pot account is not active.");
      case "single_transaction_limit":
        throw new AppError("conflict", "The transfer exceeds the transaction limit.");
      case "earmarks_protected":
        throw new AppError(
          "conflict",
          "The amount exceeds the Main account balance available after earmarks.",
        );
      case "not_cancelable":
        throw new AppError(
          "conflict",
          "Only a transfer not yet sent to the partner can be canceled.",
        );
      case "not_processable":
      case "not_confirmable":
        throw new AppError("conflict", "This transfer is unavailable in its current state.");
      case "limits_invalid":
      case "account_configuration":
        throw new AppError("service_unavailable", "Transfer processing is unavailable.");
      case "source_earmark_not_found":
        throw new AppError("not_found", "Source earmark not found.");
      case "source_earmark_not_eligible":
        throw new AppError("conflict", "The earmark cannot be converted by this transfer.");
      case "source_earmark_in_use":
        throw new AppError(
          "conflict",
          "This earmark already has an unfinished or successful conversion.",
        );
    }
  }

  if (error instanceof LedgerPostingError) {
    if (error.code === "insufficient_balance") {
      throw new AppError("conflict", "Insufficient available balance in the source account.");
    }
    throw new AppError("service_unavailable", "Transfer accounting is unavailable.");
  }

  if (
    error instanceof LedgerIdempotencyConflictError ||
    error instanceof LedgerReversalConflictError ||
    error instanceof PotTransferOutcomeConflictError
  ) {
    throw new AppError("service_unavailable", "Transfer processing requires review.");
  }

  throw error;
}
