import { describe, expect, it } from "vitest";
import { BankVerificationSchema } from "../../../src/verifications/bank-accounts/schemas.js";
import { VerificationSchema } from "../../../src/verifications/identity/schemas.js";

const id = "10101010-1010-4010-8010-101010101010";
const common = {
  id,
  merchantId: id,
  mode: "test",
  paymentProviderCode: "synthetic",
  status: "pending",
  createdAt: "2026-11-09T00:00:00Z",
  updatedAt: "2026-11-09T00:00:00Z",
};

describe("payment provider contract fields", () => {
  it("uses paymentProviderCode for bank verification", () => {
    const verification = { ...common, bankAccountId: id, method: "name_check" };
    expect(BankVerificationSchema.safeParse(verification).success).toBe(true);
    expect(
      BankVerificationSchema.safeParse({ ...verification, partner: "synthetic" }).success,
    ).toBe(false);
  });

  it("uses the current identity-verification method and provider field", () => {
    const verification = { ...common, method: "provider_kyc", level: null };
    expect(VerificationSchema.safeParse(verification).success).toBe(true);
    expect(VerificationSchema.safeParse({ ...verification, method: "partner_kyc" }).success).toBe(
      false,
    );
  });
});
