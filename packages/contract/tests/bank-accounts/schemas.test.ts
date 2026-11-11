import { expect, it } from "vitest";
import {
  CreateBankAccountBodySchema,
  ListBankAccountsQuerySchema,
} from "../../src/bank-accounts/requests.js";
import { BankAccountSchema } from "../../src/bank-accounts/schemas.js";
import { StartVerificationBodySchema } from "../../src/verifications/identity/requests.js";
import { VerificationSchema } from "../../src/verifications/identity/schemas.js";
import { bankAccount, verification } from "../support/fixtures.js";

it("accepts a typed RIB input and exposes only a masked suffix", () => {
  const body = { holderName: "Synthetic Seller", rib: "0".repeat(24) };
  expect(CreateBankAccountBodySchema.safeParse(body).success).toBe(true);
  for (const extra of [
    { verified: true },
    { imageUrl: "https://example.invalid/id" },
    { document: "synthetic" },
  ]) {
    expect(CreateBankAccountBodySchema.safeParse({ ...body, ...extra }).success).toBe(false);
  }
  expect(BankAccountSchema.parse(bankAccount)).toEqual(bankAccount);
  expect(BankAccountSchema.safeParse({ ...bankAccount, rib: body.rib }).success).toBe(false);
  expect(BankAccountSchema.safeParse({ ...bankAccount, ribEncrypted: "private" }).success).toBe(
    false,
  );
  expect(ListBankAccountsQuerySchema.parse({ includeDisabled: "false" }).includeDisabled).toBe(
    "false",
  );
});

it("accepts only payment provider flow selection and a consistent response verification level", () => {
  expect(StartVerificationBodySchema.safeParse({ method: "mon_eid" }).success).toBe(true);
  for (const extra of [
    { status: "verified" },
    { level: "level_3" },
    { providerReference: "invented" },
    { documentUrl: "https://example.invalid/id" },
  ]) {
    expect(StartVerificationBodySchema.safeParse({ method: "mon_eid", ...extra }).success).toBe(
      false,
    );
  }
  expect(VerificationSchema.parse(verification)).toEqual(verification);
  expect(
    VerificationSchema.safeParse({ ...verification, status: "pending", level: null }).success,
  ).toBe(true);
  expect(VerificationSchema.safeParse({ ...verification, status: "pending" }).success).toBe(false);
  expect(VerificationSchema.safeParse({ ...verification, level: null }).success).toBe(false);
});
