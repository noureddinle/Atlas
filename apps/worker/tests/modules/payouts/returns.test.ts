import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  findPayoutById: vi.fn(),
  findPayoutReturnByPayoutId: vi.fn(),
  confirmPayoutReturned: vi.fn(),
  withTransaction: vi.fn((_db: unknown, fn: (trx: unknown) => unknown) => fn({ trx: true })),
}));
const events = vi.hoisted(() => ({ appendPayoutEvent: vi.fn() }));

vi.mock("@atlas/db", async (original) => ({ ...(await original<object>()), ...db }));
vi.mock("../../../src/modules/payouts/events.js", () => events);

import { PayoutError } from "@atlas/db";
import { PayoutProcessingError } from "../../../src/modules/payouts/errors.js";
import {
  createPayoutReturnRecorder,
  recordPayoutReturn,
} from "../../../src/modules/payouts/returns.js";

const MERCHANT = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const PAYOUT = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001";
const RECIPIENT = "cccccccc-cccc-4ccc-8ccc-000000000001";

const payout = {
  id: PAYOUT,
  merchant_id: MERCHANT,
  recipient_id: RECIPIENT,
  payment_provider_id: 1,
  amount_minor: 10_000n,
  currency: "MAD",
  status: "paid",
  provider_transfer_reference: "TRF-1",
};
const result = {
  merchant_id: MERCHANT.toUpperCase(),
  payout_id: PAYOUT,
  payment_provider_id: 1,
  provider_transfer_reference: "TRF-1",
  amount_minor: 10_000n,
  currency: "MAD",
  account_id: RECIPIENT.toUpperCase(),
  provider_return_reference: "RET-1",
  reason_code: "account_closed" as const,
  returned_at: new Date("2026-11-30T10:00:00Z"),
};
const trx = {} as never;

beforeEach(() => {
  vi.clearAllMocks();
  db.findPayoutById.mockResolvedValue(payout);
  db.findPayoutReturnByPayoutId.mockResolvedValue(undefined);
  db.confirmPayoutReturned.mockResolvedValue({
    payout,
    payout_return: { payout_id: PAYOUT },
    replayed: false,
  });
});

describe("recordPayoutReturn", () => {
  it("records once and appends one event in the same transaction", async () => {
    await expect(recordPayoutReturn(trx, result)).resolves.toEqual({
      payoutId: PAYOUT,
      replayed: false,
      eventsCreated: 1,
    });
    expect(db.confirmPayoutReturned).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({
        merchant_id: MERCHANT,
        payout_id: PAYOUT,
        provider_return_reference: "RET-1",
        actor: { kind: "system", name: "scheduler" },
      }),
    );
    expect(db.confirmPayoutReturned.mock.calls[0]?.[1]).not.toHaveProperty("account_id");
    expect(events.appendPayoutEvent).toHaveBeenCalledWith(trx, payout, { payout_id: PAYOUT });
  });

  it("appends no event when the bank retries the same return", async () => {
    db.confirmPayoutReturned.mockResolvedValue({ payout, payout_return: {}, replayed: true });
    await expect(recordPayoutReturn(trx, result)).resolves.toMatchObject({
      replayed: true,
      eventsCreated: 0,
    });
    expect(events.appendPayoutEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["recipient", { account_id: "dddddddd-dddd-4ddd-8ddd-000000000009" }],
    ["provider", { payment_provider_id: 2 }],
    ["amount", { amount_minor: 9_999n }],
    ["currency", { currency: "EUR" }],
    ["transfer reference", { provider_transfer_reference: "TRF-2" }],
  ])("rejects a different %s before any money moves", async (_name, change) => {
    await expect(recordPayoutReturn(trx, { ...result, ...change })).rejects.toMatchObject({
      code: "result_binding_mismatch",
    });
    expect(db.confirmPayoutReturned).not.toHaveBeenCalled();
  });

  it("replays an identical stored return without taking locks", async () => {
    db.findPayoutReturnByPayoutId.mockResolvedValue({
      provider_return_reference: "RET-1",
      reason_code: "account_closed",
      returned_at: new Date("2026-11-30T10:00:00Z"),
    });
    await expect(recordPayoutReturn(trx, result)).resolves.toEqual({
      payoutId: PAYOUT,
      replayed: true,
      eventsCreated: 0,
    });
    expect(db.confirmPayoutReturned).not.toHaveBeenCalled();
    expect(events.appendPayoutEvent).not.toHaveBeenCalled();
  });

  it("sends a different stored return to the command, which decides the conflict", async () => {
    db.findPayoutReturnByPayoutId.mockResolvedValue({
      provider_return_reference: "RET-OTHER",
      reason_code: "account_closed",
      returned_at: new Date("2026-11-30T10:00:00Z"),
    });
    await recordPayoutReturn(trx, result);
    expect(db.confirmPayoutReturned).toHaveBeenCalledTimes(1);
  });

  it("asks for a retry while the payout is still processing", async () => {
    db.findPayoutById.mockResolvedValue({ ...payout, status: "processing" });
    const error = await recordPayoutReturn(trx, result).catch((e) => e);
    expect(error).toBeInstanceOf(PayoutProcessingError);
    expect(error.code).toBe("recovery_pending");
    expect(db.confirmPayoutReturned).not.toHaveBeenCalled();
  });

  it("reports an unknown payout", async () => {
    db.findPayoutById.mockResolvedValue(undefined);
    await expect(recordPayoutReturn(trx, result)).rejects.toBeInstanceOf(PayoutError);
  });

  it("the recorder opens its own transaction", async () => {
    await createPayoutReturnRecorder({ db: {} as never }).record(result);
    expect(db.withTransaction).toHaveBeenCalledTimes(1);
    expect(events.appendPayoutEvent).toHaveBeenCalledTimes(1);
  });
});
