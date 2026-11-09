const messages = {
  merchant_not_found: "Settlement merchant does not exist",
  payment_not_eligible: "Settlement line does not match a full captured payment in this context",
  payment_already_settled: "Payment already appears in settlement history",
  account_configuration: "Settlement ledger accounts are missing or inconsistent",
} as const;
export class SettlementError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "SettlementError";
  }
}
export class SettlementConflictError extends Error {
  constructor() {
    super(
      "Payment provider settlement reference was already recorded with different financial facts",
    );
    this.name = "SettlementConflictError";
  }
}
