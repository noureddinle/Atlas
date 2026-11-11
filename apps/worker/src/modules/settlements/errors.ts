import { SettlementConflictError, SettlementError } from "@software/db";

export class SettlementBindingError extends Error {
  constructor() {
    super("Settlement report does not match its queued scope.");
    this.name = "SettlementBindingError";
  }
}
export function describeSettlementFailure(error: unknown) {
  if (error instanceof SettlementBindingError)
    return { permanent: true, code: "settlement_binding_mismatch" };
  if (error instanceof SettlementConflictError)
    return { permanent: true, code: "settlement_conflict" };
  if (error instanceof SettlementError) {
    return {
      permanent: error.code === "merchant_not_found" || error.code === "payment_already_settled",
      code: `settlement_${error.code}`,
    };
  }
  if (error instanceof RangeError) return { permanent: true, code: "settlement_facts_invalid" };
  return undefined;
}
