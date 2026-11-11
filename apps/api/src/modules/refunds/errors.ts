import {
  LedgerIdempotencyConflictError,
  LedgerPostingError,
  LedgerReversalConflictError,
  RefundError,
  RefundIdempotencyConflictError,
  RefundOutcomeConflictError,
} from "@software/db";
import { AppError } from "@software/shared";

export function throwRefundError(error: unknown): never {
  if (error instanceof RefundIdempotencyConflictError) {
    throw new AppError(
      "idempotency_conflict",
      "Idempotency-Key was used for another refund intent.",
    );
  }
  if (error instanceof RefundError) {
    switch (error.code) {
      case "merchant_not_found":
      case "refund_not_found":
        throw new AppError("not_found", "Refund resource not found.");
      case "payment_not_eligible":
        throw new AppError("conflict", "The payment is not eligible for a refund.");
      case "refund_amount_exceeded":
        throw new AppError("conflict", "Refund requests exceed the refundable payment amount.");
      case "wallet_not_eligible":
        throw new AppError("conflict", "The wallet cannot request a refund.");
      case "payment_provider_not_eligible":
        throw new AppError("conflict", "The original payment provider account is unavailable.");
      case "not_cancelable":
        throw new AppError("conflict", "Only an unsent requested refund can be canceled.");
      case "legacy_refunds_require_review":
      case "legacy_metadata_missing":
        throw new AppError("conflict", "This payment or refund requires an accounting review.");
      case "account_configuration":
      case "safeguard_not_ready":
        throw new AppError("service_unavailable", "Refund accounting is unavailable.");
      case "not_processable":
      case "not_confirmable":
        throw new AppError(
          "conflict",
          "The refund cannot perform this operation in its current state.",
        );
    }
  }
  if (error instanceof LedgerPostingError) {
    if (error.code === "insufficient_balance") {
      throw new AppError("conflict", "Insufficient available wallet balance.");
    }
    throw new AppError("service_unavailable", "Refund accounting is unavailable.");
  }
  if (
    error instanceof LedgerIdempotencyConflictError ||
    error instanceof LedgerReversalConflictError ||
    error instanceof RefundOutcomeConflictError
  ) {
    throw new AppError("service_unavailable", "Refund accounting requires review.");
  }
  throw error;
}
