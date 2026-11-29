import {
  LedgerIdempotencyConflictError,
  LedgerPostingError,
  LedgerReversalConflictError,
  PotError,
  PotOutcomeConflictError,
  PotTransferError,
  PotTransferOutcomeConflictError,
} from "@atlas/db";

const permanentClosureCodes = new Set<PotError["code"]>([
  "merchant_not_found",
  "pot_not_found",
  "not_closing",
  "account_configuration",
  "pot_not_empty",
  "unfinished_transfers",
]);

export class PotClosureProcessingError extends Error {
  constructor(readonly code: "result_binding_mismatch" | "recovery_pending") {
    super("Pot closure requires recovery or review.");
    this.name = "PotClosureProcessingError";
  }
}

export function describePotClosureFailure(error: unknown) {
  if (error instanceof PotClosureProcessingError) {
    return { permanent: error.code !== "recovery_pending", code: `pot_closure_${error.code}` };
  }
  if (error instanceof PotOutcomeConflictError) {
    return { permanent: true, code: "pot_closure_outcome_conflict" };
  }
  if (error instanceof RangeError) {
    return { permanent: true, code: "pot_closure_invalid_data" };
  }
  if (error instanceof PotError) {
    return { permanent: permanentClosureCodes.has(error.code), code: `pot_closure_${error.code}` };
  }
  return undefined;
}

const permanentOpeningCodes = new Set<PotError["code"]>([
  "merchant_not_found",
  "wallet_not_found",
  "pot_not_found",
  "not_openable",
  "not_confirmable",
  "account_configuration",
]);

const permanentTransferCodes = new Set<PotTransferError["code"]>([
  "merchant_not_found",
  "pot_not_found",
  "pot_transfer_not_found",
  "not_processable",
  "not_confirmable",
  "not_cancelable",
  "account_configuration",
  "limits_invalid",
]);

export class PotTransferProcessingError extends Error {
  constructor(readonly code: "result_binding_mismatch" | "recovery_pending") {
    super("Pot transfer requires recovery or review.");
    this.name = "PotTransferProcessingError";
  }
}

export function describePotTransferFailure(error: unknown) {
  if (error instanceof PotTransferProcessingError) {
    return {
      permanent: error.code !== "recovery_pending",
      code: `pot_transfer_${error.code}`,
    };
  }

  if (error instanceof PotTransferOutcomeConflictError) {
    return {
      permanent: true,
      code: "pot_transfer_outcome_conflict",
    };
  }

  if (
    error instanceof LedgerPostingError ||
    error instanceof LedgerIdempotencyConflictError ||
    error instanceof LedgerReversalConflictError
  ) {
    return {
      permanent: true,
      code: "pot_transfer_accounting_conflict",
    };
  }

  if (error instanceof RangeError) {
    return {
      permanent: true,
      code: "pot_transfer_invalid_data",
    };
  }

  if (error instanceof PotTransferError) {
    return {
      permanent: permanentTransferCodes.has(error.code),
      code: `pot_transfer_${error.code}`,
    };
  }

  return undefined;
}

export class PotOpeningProcessingError extends Error {
  constructor(readonly code: "result_binding_mismatch" | "recovery_pending") {
    super("Pot opening requires recovery or review.");
    this.name = "PotOpeningProcessingError";
  }
}

export function describePotOpeningFailure(error: unknown) {
  if (error instanceof PotOpeningProcessingError) {
    return {
      permanent: error.code !== "recovery_pending",
      code: `pot_opening_${error.code}`,
    };
  }

  if (error instanceof PotOutcomeConflictError) {
    return {
      permanent: true,
      code: "pot_opening_outcome_conflict",
    };
  }

  if (error instanceof RangeError) {
    return {
      permanent: true,
      code: "pot_opening_invalid_data",
    };
  }

  if (error instanceof PotError) {
    return {
      permanent: permanentOpeningCodes.has(error.code),
      code: `pot_opening_${error.code}`,
    };
  }

  return undefined;
}
