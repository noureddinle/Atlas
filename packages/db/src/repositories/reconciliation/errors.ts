export class ReconciliationError extends Error {
  constructor(
    readonly code:
      | "partner_not_found"
      | "future_cutoff"
      | "amount_range_exceeded"
      | "invalid_journal_balance",
  ) {
    super(
      {
        partner_not_found: "Reconciliation partner does not exist",
        future_cutoff: "Partner statement cutoff is later than the ledger snapshot",
        amount_range_exceeded: "Reconciliation totals exceed the supported BIGINT range",
        invalid_journal_balance:
          "Protected journal totals are negative; investigate before recording a balance comparison",
      }[code],
    );
    this.name = "ReconciliationError";
  }
}
export class ReconciliationConflictError extends Error {
  constructor() {
    super("Reconciliation run key was already used for different statement facts");
    this.name = "ReconciliationConflictError";
  }
}
