const messages = {
  merchant_not_found: "Earmark merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure earmarks",
  wallet_not_found: "Wallet does not exist for this merchant",
  wallet_not_eligible: "Wallet cannot configure earmarks",
  earmark_not_found: "Earmark does not exist for this merchant",
  earmark_archived: "Archived earmarks cannot be updated",
  earmark_converting:
    "Earmark cannot be changed while its pot conversion is unfinished",
} as const;

export class EarmarkError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "EarmarkError";
  }
}