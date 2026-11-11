import { PaymentError, PaymentOutcomeConflictError } from "@software/db";

const permanentCodes = new Set<PaymentError["code"]>([
  "merchant_not_found",
  "payment_not_found",
  "legacy_metadata_missing",
  "not_processable",
]);

export class PaymentRecoveryPendingError extends Error {
  constructor() {
    super("Payment submission is awaiting provider recovery.");
    this.name = "PaymentRecoveryPendingError";
  }
}

export function describePaymentFailure(error: unknown) {
  if (error instanceof PaymentRecoveryPendingError) {
    return { permanent: false, code: "payment_recovery_pending" };
  }
  if (error instanceof PaymentOutcomeConflictError) {
    return { permanent: true, code: "payment_outcome_conflict" };
  }
  if (error instanceof PaymentError) {
    return { permanent: permanentCodes.has(error.code), code: `payment_${error.code}` };
  }
  return undefined;
}
