import { PayoutError, PayoutOutcomeConflictError } from "@software/db";

const permanentCodes = new Set<PayoutError["code"]>([
  "merchant_not_found",
  "payout_not_found",
  "legacy_metadata_missing",
  "not_processable",
]);

export class PayoutProcessingError extends Error {
  constructor(readonly code: "result_binding_mismatch" | "recovery_pending") {
    super("Payout processing requires recovery or review.");
    this.name = "PayoutProcessingError";
  }
}

export function describePayoutFailure(error: unknown) {
  if (error instanceof PayoutProcessingError) {
    return { permanent: error.code !== "recovery_pending", code: `payout_${error.code}` };
  }
  if (error instanceof PayoutOutcomeConflictError) {
    return { permanent: true, code: "payout_outcome_conflict" };
  }
  if (error instanceof PayoutError) {
    return { permanent: permanentCodes.has(error.code), code: `payout_${error.code}` };
  }
  return undefined;
}
