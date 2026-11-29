export class ReconciliationError extends Error {
  constructor(
    readonly code:
      | "payment_provider_not_found"
      | "future_cutoff"
      | "amount_range_exceeded"
      | "invalid_journal_balance"
      | "account_not_found"
      | "account_reference_missing"
      | "account_reference_mismatch",
  ) {
    super(
      {
        payment_provider_not_found: "Reconciliation payment provider does not exist",
        future_cutoff: "Payment provider statement cutoff is later than the ledger snapshot",
        amount_range_exceeded: "Reconciliation totals exceed the supported BIGINT range",
        invalid_journal_balance:
          "Protected journal totals are negative; investigate before recording a balance comparison",
        account_not_found:
          "Reconciled account does not exist for this merchant, partner and currency",
        account_reference_missing:
          "The account has no recorded partner reference, so no partner evidence can match it",
        account_reference_mismatch:
          "The partner statement names a different account than the one being reconciled",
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
