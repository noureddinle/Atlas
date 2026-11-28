import {
  LedgerIdempotencyConflictError,
  LedgerPostingError,
  LedgerReversalConflictError,
  PotError,
  PotOutcomeConflictError,
  PotTransferError,
  PotTransferIdempotencyConflictError,
  PotTransferOutcomeConflictError,
} from "@atlas/db";
import { AppError } from "@atlas/shared";

export function throwPotError(error: unknown): never {
  if (error instanceof PotTransferIdempotencyConflictError) {
    throw new AppError(
      "idempotency_conflict",
      "Idempotency-Key was used for another pot transfer intent.",
    );
  }

  if (error instanceof PotError || error instanceof PotTransferError) {
    switch (error.code) {
      case "merchant_not_found":
      case "wallet_not_found":
      case "pot_not_found":
      case "pot_transfer_not_found":
        throw new AppError("not_found", "Pot resource not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "The merchant cannot perform this pot operation.");

      case "wallet_not_eligible":
        throw new AppError("conflict", "The wallet cannot perform this pot operation.");

      case "payment_provider_not_eligible":
        throw new AppError("conflict", "The wallet's provider account is unavailable.");

      case "pot_closed":
        throw new AppError("conflict", "Closed pots cannot be updated.");

      case "pot_not_closable":
        throw new AppError("conflict", "Only active or failed pots can be closed.");

      case "pot_not_empty":
        throw new AppError("conflict", "The pot must be empty before closing.");

      case "unfinished_transfers":
        throw new AppError("conflict", "The pot has unfinished transfers.");

      case "pot_not_eligible":
        throw new AppError("conflict", "The pot is not ready for transfers.");

      case "single_transaction_limit":
        throw new AppError("conflict", "The pot transfer exceeds the transaction limit.");

      case "earmarks_protected":
        throw new AppError(
          "conflict",
          "The transfer amount exceeds the wallet balance available after earmarks.",
        );

      case "not_cancelable":
        throw new AppError(
          "conflict",
          "Only an unsent pending pot transfer can be canceled.",
        );

      case "not_openable":
      case "not_processable":
      case "not_confirmable":
        throw new AppError(
          "conflict",
          "This pot operation is unavailable in its current state.",
        );

      case "limits_invalid":
      case "account_configuration":
        throw new AppError("service_unavailable", "Pot processing is unavailable.");
      case "source_earmark_not_found":
        throw new AppError("not_found", "Source earmark not found.");

      case "source_earmark_not_eligible":
        throw new AppError(
          "conflict",
          "The earmark cannot be converted into this pot.",
        );

      case "source_earmark_in_use":
        throw new AppError(
          "conflict",
          "This earmark already has an unfinished or successful pot conversion.",
        );
    }
  }

  if (error instanceof LedgerPostingError) {
    if (error.code === "insufficient_balance") {
      throw new AppError("conflict", "Insufficient available balance for the pot transfer.");
    }

    throw new AppError("service_unavailable", "Pot accounting is unavailable.");
  }

  if (
    error instanceof LedgerIdempotencyConflictError ||
    error instanceof LedgerReversalConflictError ||
    error instanceof PotOutcomeConflictError ||
    error instanceof PotTransferOutcomeConflictError
  ) {
    throw new AppError("service_unavailable", "Pot processing requires review.");
  }

  throw error;
}