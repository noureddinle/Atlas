export function assertBankVerificationReference(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("Partner bank verification reference must not be blank");
  }
}
