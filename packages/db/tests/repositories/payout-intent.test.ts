import { describe, expect, it } from "vitest";
import { preparePayoutIntent } from "../../src/repositories/payouts/intent.js";
import type { RequestPayoutInput } from "../../src/repositories/payouts/types.js";

const input: RequestPayoutInput = {
  merchant_id: "10101010-1010-4010-8010-101010101010",
  source_account_id: "20202020-2020-4020-8020-202020202020",
  recipient_id: "30303030-3030-4030-8030-303030303030",
  currency: "MAD",
  amount_minor: 1000n,
  fee_minor: 10n,
  idempotency_key: "accounts-rename-regression",
  actor: { kind: "system", name: "api" },
};

const historicalHash = "e020fb0887f34ea3c6d1bc71d7c33ca11677ff328bb02583f71c4e84fe42d852";

describe("payout earmark release intent", () => {
  it("keeps historical requests replayable when release is omitted or false", () => {
    expect(preparePayoutIntent(input).request_hash).toBe(historicalHash);
    expect(preparePayoutIntent({ ...input, release_earmarks: false }).request_hash).toBe(
      historicalHash,
    );
  });

  it("binds explicit release consent to a different intent under the same key", () => {
    const protectedIntent = preparePayoutIntent(input);
    const releaseIntent = preparePayoutIntent({ ...input, release_earmarks: true });

    expect(releaseIntent.idempotency_key).toBe(protectedIntent.idempotency_key);
    expect(releaseIntent.request_hash).not.toBe(protectedIntent.request_hash);
    expect(releaseIntent.release_earmarks).toBe(true);
    expect(protectedIntent.release_earmarks).toBe(false);
    expect(preparePayoutIntent({ ...input, release_earmarks: false }).release_earmarks).toBe(false);
  });

  it("fingerprints the amount and Atlas fee independently of release consent", () => {
    const released = { ...input, release_earmarks: true };
    const hash = preparePayoutIntent(released).request_hash;

    expect(preparePayoutIntent({ ...released, amount_minor: 1001n }).request_hash).not.toBe(hash);
    expect(preparePayoutIntent({ ...released, fee_minor: 11n }).request_hash).not.toBe(hash);
  });

  it.each(["true", "false", "", 1, 0, null, {}, []])(
    "rejects a non-boolean release flag: %j",
    (value) => {
      const invalid = { ...input, release_earmarks: value } as unknown as RequestPayoutInput;
      expect(() => preparePayoutIntent(invalid)).toThrow(
        "Payout earmark release flag must be a boolean",
      );
    },
  );
});
