import { expect, it } from "vitest";
import { CreateRecipientBodySchema } from "../../src/recipients/requests.js";
import { RecipientSchema } from "../../src/recipients/schemas.js";
import { StartVerificationBodySchema } from "../../src/verifications/identity/requests.js";
import { VerificationSchema } from "../../src/verifications/identity/schemas.js";
import { recipient, verification } from "../support/fixtures.js";

it("accepts only a RIB with a valid control key and exposes only a masked suffix", () => {
  const body = {
    displayName: "Synthetic supplier",
    holderName: "Synthetic Seller",
    rib: "001810007800020110620221",
  };
  expect(CreateRecipientBodySchema.safeParse(body).success).toBe(true);
  expect(CreateRecipientBodySchema.safeParse({ ...body, rib: "0".repeat(24) }).success).toBe(false);
  expect(
    CreateRecipientBodySchema.safeParse({ ...body, rib: "001810007800020110620222" }).success,
  ).toBe(false);
  for (const extra of [{ verified: true }, { proof: { method: "totp" } }, { document: "x" }]) {
    expect(CreateRecipientBodySchema.safeParse({ ...body, ...extra }).success).toBe(false);
  }
  expect(RecipientSchema.parse(recipient)).toEqual(recipient);
  expect(RecipientSchema.safeParse({ ...recipient, rib: body.rib }).success).toBe(false);
  expect(RecipientSchema.safeParse({ ...recipient, status: "active" }).success).toBe(false);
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
