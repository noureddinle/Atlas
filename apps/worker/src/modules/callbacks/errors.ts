import {
  InvoiceError,
  PaymentError,
  PaymentOutcomeConflictError,
} from "@software/db";

const terminalInvoiceCodes = new Set<InvoiceError["code"]>([
  "merchant_not_found",
  "invoice_not_found",
  "payment_not_eligible",
  "payment_conflict",
]);

export class CallbackRejectedError extends Error {
  constructor(readonly code: string) {
    super("Payment callback requires review.");
    this.name = "CallbackRejectedError";
  }
}

export function describeCallbackFailure(error: unknown) {
  if (error instanceof CallbackRejectedError) {
    return { terminal: true, code: error.code };
  }

  if (error instanceof PaymentOutcomeConflictError) {
    return {
      terminal: true,
      code: "payment_outcome_conflict",
    };
  }

  if (error instanceof PaymentError) {
    return {
      terminal:
        error.code === "legacy_metadata_missing" ||
        error.code === "payment_not_found",
      code: `payment_${error.code}`,
    };
  }

  if (error instanceof InvoiceError) {
    return {
      terminal: terminalInvoiceCodes.has(error.code),
      code: `invoice_${error.code}`,
    };
  }

  return {
    terminal: false,
    code: "callback_processing_failed",
  };
}