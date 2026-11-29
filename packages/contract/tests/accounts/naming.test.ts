import { describe, expect, it } from "vitest";
import {
  accountsContract,
  apiContracts,
  checkoutContract,
  featureContracts,
  JOB_NAMES,
  JobPayloadSchemas,
  MerchantEventSchema,
  PayoutSchema,
  RecipientResponseSchema,
  RequestPayoutBodySchema,
  recipientsContract,
  recipientVerificationsContract,
} from "../../src/index.js";
import { id, payout, recipient, timestamp } from "../support/fixtures.js";

describe("accounts and checkout ownership", () => {
  it("publishes one checkout group with unchanged origin paths and access policies", () => {
    expect(featureContracts.checkout).toBe(checkoutContract);
    expect(featureContracts).not.toHaveProperty("checkout-origins");
    expect(Object.keys(checkoutContract)).toHaveLength(11);
    for (const route of Object.values(checkoutContract)) {
      expect(apiContracts.filter((candidate) => candidate === route)).toHaveLength(1);
    }
    expect(checkoutContract.createOrigin.url).toBe("/v1/merchants/:merchantId/checkout-origins");
    expect(checkoutContract.createOrigin.config.access).toEqual({
      kind: "merchant",
      verifiedEmail: true,
      roles: ["owner", "admin"],
    });
    expect(checkoutContract.listOrigins.config.access.roles).toContain("viewer");
    expect(checkoutContract.create.config.access.apiKeyPermission).toBe("checkout:write");
  });

  it("keeps accounts for Main and pot accounts and recipients for destinations", () => {
    expect(featureContracts.accounts).toBe(accountsContract);
    expect(featureContracts.recipients).toBe(recipientsContract);
    expect(featureContracts).not.toHaveProperty("bank-accounts");
    expect(featureContracts).not.toHaveProperty("pots");
    expect(Object.keys(accountsContract).sort()).toEqual(
      ["balance", "closePot", "createPot", "get", "list", "updatePot"].sort(),
    );
    expect(recipientVerificationsContract.start.url).toBe(
      "/v1/merchants/:merchantId/recipients/:recipientId/verifications",
    );
    for (const route of [
      ...Object.values(accountsContract),
      ...Object.values(recipientsContract),
    ]) {
      expect(route.config.access).not.toHaveProperty("apiKeyPermission");
    }
    expect(RecipientResponseSchema.parse({ recipient })).toEqual({ recipient });
    const request = { sourceAccountId: id, recipientId: id, amountMinor: "100", currency: "MAD" };
    expect(RequestPayoutBodySchema.safeParse(request).success).toBe(true);
    const { recipientId, ...previous } = request;
    expect(RequestPayoutBodySchema.safeParse({ ...previous, accountId: recipientId }).success).toBe(
      false,
    );
  });
});

describe("durable account payloads", () => {
  const scope = { merchantId: id, paymentProviderId: 7, verificationId: id };
  const schema = JobPayloadSchemas[JOB_NAMES.processAccountVerification];

  it("accepts scoped account IDs and rejects obsolete or ambiguous fields", () => {
    const current = { ...scope, version: 1, accountId: id };
    expect(schema.parse(current)).toEqual(current);
    expect(JOB_NAMES.processAccountVerification).toBe("process-bank-verification");
    for (const invalid of [
      { ...scope, version: 2, accountId: id },
      { ...scope, version: 1, bankAccountId: id },
      { ...current, bankAccountId: id },
      { ...scope, version: 1, bankAccountId: "invalid" },
      { ...current, version: 3 },
      { ...current, rib: "sensitive" },
    ]) {
      expect(schema.safeParse(invalid).success).toBe(false);
    }
  });

  it("publishes payout snapshots with their source account and recipient", () => {
    const { recipientId, id: payoutId, merchantId, sourceAccountId, ...state } = payout;
    const previous = {
      id: payoutId,
      merchantId,
      walletId: sourceAccountId,
      accountId: recipientId,
      ...state,
    };
    const event = {
      id,
      merchantId: id,
      createdAt: timestamp,
      apiVersion: "v1",
      type: "payout.requested",
      data: { payout },
    };
    expect(JSON.stringify(MerchantEventSchema.parse(event))).toBe(JSON.stringify(event));
    expect(MerchantEventSchema.safeParse({ ...event, data: { payout: previous } }).success).toBe(
      false,
    );
    expect(PayoutSchema.safeParse(previous).success).toBe(false);
    expect(
      MerchantEventSchema.safeParse({
        ...event,
        data: { payout: { ...previous, recipientId } },
      }).success,
    ).toBe(false);
  });
});
