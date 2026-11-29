import { describe, expect, it } from "vitest";
import { VerificationSchema } from "../../../src/verifications/identity/schemas.js";
import { RecipientVerificationSchema } from "../../../src/verifications/recipients/schemas.js";

const id = "10101010-1010-4010-8010-101010101010";
const common = {
  id,
  merchantId: id,
  paymentProviderCode: "synthetic",
  status: "pending",
  createdAt: "2026-11-09T00:00:00Z",
  updatedAt: "2026-11-09T00:00:00Z",
};

describe("payment provider contract fields", () => {
  it("uses paymentProviderCode for recipient ownership verification", () => {
    const verification = { ...common, recipientId: id, method: "name_check" };
    expect(RecipientVerificationSchema.safeParse(verification).success).toBe(true);
    expect(
      RecipientVerificationSchema.safeParse({ ...verification, partner: "synthetic" }).success,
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
