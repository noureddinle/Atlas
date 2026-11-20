const messages = {
  merchant_not_found: "Customer merchant does not exist",
  customer_not_found: "Customer does not exist in this context",
  customer_conflict: "Customer ID or email is already in use",
  customer_anonymized: "Anonymized customer records cannot be changed",
} as const;

export class CustomerError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "CustomerError";
  }
}
