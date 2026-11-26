import type { DatabaseTransaction } from "@atlas/db";
import { describe, expect, it } from "vitest";
import { createPayoutFeePolicy } from "../../src/bootstrap/fees.js";

const transaction = {} as DatabaseTransaction;

const input = {
  merchant_id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
  wallet_id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
  account_id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000003",
  currency: "MAD" as const,
};

describe("Atlas payout fees", () => {
  it.each([
    [1n, 0n],
    [24n, 0n],
    [25n, 1n],
    [26n, 1n],
    [75n, 2n],
    [100_000n, 2_000n],
    [9_007_199_254_740_993n, 180_143_985_094_820n],
  ])(
    "quotes %s centimes with a fee of %s centimes",
    async (amountMinor, expectedFee) => {
      const quoteFee = createPayoutFeePolicy();

      await expect(
        quoteFee(transaction, {
          ...input,
          amount_minor: amountMinor,
        }),
      ).resolves.toBe(expectedFee);
    },
  );

  it.each([
    { basisPoints: 300, expectedFee: 3_000n },
    { basisPoints: 0, expectedFee: 0n },
  ])("honors the configured rate $basisPoints", async ({
    basisPoints,
    expectedFee,
  }) => {
    const quoteFee = createPayoutFeePolicy({
      FEE_BASIS_POINTS: basisPoints,
    });

    await expect(
      quoteFee(transaction, {
        ...input,
        amount_minor: 100_000n,
      }),
    ).resolves.toBe(expectedFee);
  });

  it.each([-1, 200.5, 10_001, NaN, Infinity])(
    "rejects an invalid rate %s",
    (basisPoints) => {
      expect(() =>
        createPayoutFeePolicy({
          FEE_BASIS_POINTS: basisPoints,
        }),
      ).toThrow();
    },
  );
});