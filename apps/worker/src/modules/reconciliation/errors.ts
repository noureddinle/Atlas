import { ReconciliationConflictError, ReconciliationError } from "@software/db";

export class ReconciliationBindingError extends Error {
  constructor() {
    super("Reconciliation statement does not match its queued scope.");
    this.name = "ReconciliationBindingError";
  }
}
export function describeReconciliationFailure(error: unknown) {
  if (error instanceof ReconciliationBindingError)
    return { permanent: true, code: "reconciliation_binding_mismatch" };
  if (error instanceof ReconciliationConflictError)
    return { permanent: true, code: "reconciliation_conflict" };
  if (error instanceof ReconciliationError) {
    return { permanent: error.code !== "future_cutoff", code: `reconciliation_${error.code}` };
  }
  if (error instanceof RangeError) return { permanent: true, code: "reconciliation_facts_invalid" };
  return undefined;
}
