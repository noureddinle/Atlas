export function assertRecipientVerificationReference(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("Payment provider bank verification reference must not be blank");
  }
}
