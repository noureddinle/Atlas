const messages = {
  merchant_not_found: "Recipient merchant does not exist",
  recipient_not_found: "Recipient does not exist for this merchant",
  recipient_not_pending: "Only recipients awaiting confirmation can be confirmed",
  recipient_disabled: "Disabled recipients cannot change",
  challenge_invalid:
    "Confirmation challenge is unknown, expired, revoked, already used or issued to another user",
} as const;

export class RecipientError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "RecipientError";
  }
}
