import type { PaymentProviderVerificationResult, VerificationLevel } from "./types.js";

const verificationLevels = [
  "level_1",
  "level_2",
  "level_3",
] as const satisfies readonly VerificationLevel[];

export function assertProviderReference(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("Payment provider verification reference must not be blank");
  }
}

export function assertPaymentProviderVerificationResult(
  input: PaymentProviderVerificationResult,
): void {
  if (input.status === "verified") {
    if (!verificationLevels.some((level) => level === input.level)) {
      throw new RangeError("Verified payment provider results require a valid verification level");
    }
    return;
  }

  if ((input.status !== "rejected" && input.status !== "expired") || input.level !== null) {
    throw new RangeError("Rejected or expired payment provider results require a null level");
  }
}
