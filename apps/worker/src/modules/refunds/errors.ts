import {
  LedgerIdempotencyConflictError,
  LedgerReversalConflictError,
  RefundError,
  RefundOutcomeConflictError,
} from "@software/db";

const permanentCodes = new Set<RefundError["code"]>([
  "merchant_not_found",
  "refund_not_found",
  "payment_not_eligible",
  "legacy_metadata_missing",
  "legacy_refunds_require_review",
  "refund_amount_exceeded",
  "not_processable",
  "not_confirmable",
  "not_cancelable",
]);

export class RefundProcessingError extends Error {
  constructor(readonly code: "result_binding_mismatch" | "recovery_pending") {
    super("Refund processing requires recovery or review.");
    this.name = "RefundProcessingError";
  }
}

export function describeRefundFailure(error: unknown) {
  if (error instanceof RefundProcessingError) {
    return { permanent: error.code !== "recovery_pending", code: `refund_${error.code}` };
  }
  if (error instanceof RefundOutcomeConflictError) {
    return { permanent: true, code: "refund_outcome_conflict" };
  }
  if (
    error instanceof LedgerIdempotencyConflictError ||
    error instanceof LedgerReversalConflictError
  ) {
    return { permanent: true, code: "refund_accounting_conflict" };
  }
  if (error instanceof RangeError) {
    return { permanent: true, code: "refund_invalid_result" };
  }
  if (error instanceof RefundError) {
    return { permanent: permanentCodes.has(error.code), code: `refund_${error.code}` };
  }
  return undefined;
}
