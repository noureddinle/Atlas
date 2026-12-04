import { PayoutOutcomeConflictError } from "@atlas/db";
import type { JobQueue } from "@atlas/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PayoutProcessingError } from "../../../src/modules/payouts/errors.js";
import { createPayoutReturnsHandler } from "../../../src/modules/payouts/feed.js";

const item = (n: number) => ({
  merchant_id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
  payout_id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12, "0")}`,
  payment_provider_id: 1,
  provider_transfer_reference: `TRF-${n}`,
  amount_minor: 100n,
  currency: "MAD",
  account_id: "cccccccc-cccc-4ccc-8ccc-000000000001",
  provider_return_reference: `RET-${n}`,
  reason_code: "bank_returned" as const,
  returned_at: new Date("2026-11-30T10:00:00Z"),
});

function setup(items = [item(1), item(2)], nextPage: string | null = null) {
  const fetchPayoutReturns = vi.fn(async () => ({ items, nextPage }));
  const recorder = {
    record: vi.fn(async (r: { payout_id: string }) => ({
      payoutId: r.payout_id,
      replayed: false,
      eventsCreated: 1,
    })),
  };
  const queue = { send: vi.fn<JobQueue["send"]>(async () => "job") };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const handler = createPayoutReturnsHandler({ fetchPayoutReturns, recorder, queue });
  const run = (payload: object = { version: 1 }) =>
    handler(payload as never, { signal: new AbortController().signal, logger } as never);
  return { fetchPayoutReturns, recorder, queue, logger, run };
}

describe("payout return feed", () => {
  beforeEach(() => vi.useRealTimers());

  it("records each return and wakes the outbox once", async () => {
    const t = setup();
    await t.run();
    expect(t.recorder.record).toHaveBeenCalledTimes(2);
    expect(t.queue.send).toHaveBeenCalledTimes(1);
    expect(t.queue.send.mock.calls[0]?.[0]).toMatchObject({ name: "publish-outbox" });
  });

  it("starts a 14-day window when there is no cursor", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-30T12:00:00Z") });
    const t = setup([]);
    await t.run();
    expect(t.fetchPayoutReturns).toHaveBeenCalledWith(
      { since: new Date("2026-11-16T12:00:00Z"), page: null },
      expect.anything(),
    );
    expect(t.queue.send).not.toHaveBeenCalled();
  });

  it("continues the same window on the next page", async () => {
    const t = setup([], "page-2");
    await t.run({ version: 1, cursor: { since: "2026-11-16T12:00:00.000Z", page: "page-1" } });
    expect(t.queue.send).toHaveBeenCalledWith(
      expect.objectContaining({ name: "poll-payout-returns" }),
      { version: 1, cursor: { since: "2026-11-16T12:00:00.000Z", page: "page-2" } },
      expect.objectContaining({ singletonKey: "2026-11-16T12:00:00.000Z:page-2" }),
    );
  });

  it("skips a bad return, keeps going, and flags it for review", async () => {
    const t = setup([item(1), item(2), item(3)]);
    t.recorder.record
      .mockRejectedValueOnce(new PayoutOutcomeConflictError())
      .mockRejectedValueOnce(new PayoutProcessingError("recovery_pending"));
    await t.run();
    expect(t.recorder.record).toHaveBeenCalledTimes(3);
    expect(t.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ code: "payout_outcome_conflict" }),
      expect.any(String),
    );
    expect(t.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ code: "payout_recovery_pending" }),
      expect.any(String),
    );
    expect(t.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ recorded: 1, rejected: 1, deferred: 1 }),
      expect.any(String),
    );
  });

  it("treats a malformed return as permanent", async () => {
    const t = setup([item(1)]);
    t.recorder.record.mockRejectedValueOnce(new RangeError("bad reference"));
    await t.run();
    expect(t.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ code: "payout_return_invalid" }),
      expect.any(String),
    );
  });

  it("fails the job on an unexpected error so it is retried", async () => {
    const t = setup([item(1)]);
    t.recorder.record.mockRejectedValueOnce(new Error("connection reset"));
    await expect(t.run()).rejects.toThrow("connection reset");
  });

  it("rejects an invalid page from the adapter", async () => {
    const t = setup(Array.from({ length: 101 }, (_, n) => item(n)));
    await expect(t.run()).rejects.toThrow("invalid page");
    expect(t.recorder.record).not.toHaveBeenCalled();
  });

  it("does not wake the outbox when everything replayed", async () => {
    const t = setup();
    t.recorder.record.mockResolvedValue({ payoutId: "x", replayed: true, eventsCreated: 0 });
    await t.run();
    expect(t.queue.send).not.toHaveBeenCalled();
  });
});
