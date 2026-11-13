import { expect, it } from "vitest";
import { CreateAccountBodySchema, ListAccountsQuerySchema } from "../../src/accounts/requests.js";
import { AccountSchema } from "../../src/accounts/schemas.js";
import { StartVerificationBodySchema } from "../../src/verifications/identity/requests.js";
import { VerificationSchema } from "../../src/verifications/identity/schemas.js";
import { account, verification } from "../support/fixtures.js";

it("accepts a typed RIB input and exposes only a masked suffix", () => {
  const body = { holderName: "Synthetic Seller", rib: "0".repeat(24) };
  expect(CreateAccountBodySchema.safeParse(body).success).toBe(true);
  for (const extra of [
    { verified: true },
    { imageUrl: "https://example.invalid/id" },
    { document: "synthetic" },
  ]) {
    expect(CreateAccountBodySchema.safeParse({ ...body, ...extra }).success).toBe(false);
  }
  expect(AccountSchema.parse(account)).toEqual(account);
  expect(AccountSchema.safeParse({ ...account, rib: body.rib }).success).toBe(false);
  expect(AccountSchema.safeParse({ ...account, ribEncrypted: "private" }).success).toBe(false);
  expect(ListAccountsQuerySchema.parse({ includeDisabled: "false" }).includeDisabled).toBe("false");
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
