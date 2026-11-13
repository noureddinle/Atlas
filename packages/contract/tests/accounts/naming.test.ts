import { describe, expect, it } from "vitest";
import {
  AccountResponseSchema,
  accountsContract,
  accountVerificationsContract,
  apiContracts,
  checkoutContract,
  featureContracts,
  JOB_NAMES,
  JobPayloadSchemas,
  MerchantEventSchema,
  PayoutSchema,
  RequestPayoutBodySchema,
} from "../../src/index.js";
import { account, id, payout, timestamp } from "../support/fixtures.js";

describe("accounts and checkout ownership", () => {
  it("publishes one checkout group with unchanged origin paths and access policies", () => {
    expect(featureContracts.checkout).toBe(checkoutContract);
    expect(featureContracts).not.toHaveProperty("checkout-origins");
    expect(Object.keys(checkoutContract)).toHaveLength(10);
    for (const route of Object.values(checkoutContract)) {
      expect(apiContracts.filter((candidate) => candidate === route)).toHaveLength(1);
    }
    expect(checkoutContract.createOrigin.url).toBe(
      "/v1/merchants/:merchantId/:mode/checkout-origins",
    );
    expect(checkoutContract.createOrigin.config.access).toEqual({
      kind: "merchant",
      verifiedEmail: true,
      roles: ["owner", "admin"],
    });
    expect(checkoutContract.listOrigins.config.access.roles).toContain("viewer");
    expect(checkoutContract.create.config.access.apiKeyPermission).toBe("checkout:write");
  });

  it("uses account names throughout URLs, responses and payout inputs", () => {
    expect(featureContracts.accounts).toBe(accountsContract);
    expect(featureContracts).not.toHaveProperty("bank-accounts");
    expect(accountsContract.get.url).toBe("/v1/merchants/:merchantId/accounts/:accountId");
    expect(accountVerificationsContract.start.url).toBe(
      "/v1/merchants/:merchantId/:mode/accounts/:accountId/verifications",
    );
    expect(AccountResponseSchema.parse({ account })).toEqual({ account });
    expect(AccountResponseSchema.safeParse({ bankAccount: account }).success).toBe(false);
    const request = { walletId: id, accountId: id, amountMinor: "100", currency: "MAD" };
    expect(RequestPayoutBodySchema.safeParse(request).success).toBe(true);
    const { accountId, ...previous } = request;
    expect(
      RequestPayoutBodySchema.safeParse({ ...previous, bankAccountId: accountId }).success,
    ).toBe(false);
  });
});

describe("durable account payloads", () => {
  const scope = { merchantId: id, mode: "test", paymentProviderId: 7, verificationId: id };
  const schema = JobPayloadSchemas[JOB_NAMES.processAccountVerification];

  it("normalizes old queued jobs while requiring version 2 for new account fields", () => {
    const current = { ...scope, version: 2, accountId: id };
    expect(schema.parse(current)).toEqual(current);
    expect(schema.parse({ ...scope, version: 1, bankAccountId: id })).toEqual(current);
    expect(JOB_NAMES.processAccountVerification).toBe("process-bank-verification");
    for (const invalid of [
      { ...scope, version: 1, accountId: id },
      { ...current, bankAccountId: id },
      { ...scope, version: 1, bankAccountId: "invalid" },
      { ...current, version: 3 },
      { ...current, rib: "sensitive" },
    ]) {
      expect(schema.safeParse(invalid).success).toBe(false);
    }
  });

  it("keeps historical payout events readable without changing their serialized snapshot", () => {
    const { accountId, id: payoutId, merchantId, walletId, ...state } = payout;
    const previous = { id: payoutId, merchantId, walletId, bankAccountId: accountId, ...state };
    const event = {
      id,
      merchantId: id,
      mode: "test",
      createdAt: timestamp,
      apiVersion: "v1",
      type: "payout.requested",
      data: { payout: previous },
    };
    expect(JSON.stringify(MerchantEventSchema.parse(event))).toBe(JSON.stringify(event));
    expect(MerchantEventSchema.safeParse({ ...event, data: { payout } }).success).toBe(true);
    expect(PayoutSchema.safeParse(previous).success).toBe(false);
    expect(
      MerchantEventSchema.safeParse({
        ...event,
        data: { payout: { ...previous, accountId } },
      }).success,
    ).toBe(false);
  });
});
