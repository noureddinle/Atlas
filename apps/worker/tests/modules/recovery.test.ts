import type { DatabaseClient } from "@atlas/db";
import {
  type JobContext,
  noopLogger,
  processPaymentJob,
  processRefundJob,
  recoverPaymentsJob,
  recoverRefundsJob,
} from "@atlas/infra";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPaymentRecoveryHandler } from "../../src/modules/payments/recovery.js";
import { createRefundRecoveryHandler } from "../../src/modules/refunds/recovery.js";

const mocks = vi.hoisted(() => ({
  listRecoverablePayments: vi.fn(),
  listRecoverableRefunds: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...mocks,
}));

const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const now = new Date("2026-11-24T10:00:00.000Z");
const cutoff = "2026-11-24T09:55:00.000Z";
const db = {} as DatabaseClient;

describe.each(["payment", "refund"] as const)("%s recovery sweep", (resource) => {
  const payment = resource === "payment";
  const list = payment ? mocks.listRecoverablePayments : mocks.listRecoverableRefunds;
  const workJob = payment ? processPaymentJob : processRefundJob;
  const recoveryJob = payment ? recoverPaymentsJob : recoverRefundsJob;
  const dbCursorKey = payment ? "after_payment_id" : "after_refund_id";
  const cursorKey = payment ? "afterPaymentId" : "afterRefundId";
  const targetKey = payment ? "payment_id" : "refund_id";
  const payloadKey = payment ? "paymentId" : "refundId";
  let controller: AbortController;
  const send = vi.fn();
  const info = vi.fn();

  function target(value: number) {
    return { [targetKey]: id(value), merchant_id: id(value % 2 === 0 ? 900 : 901) };
  }

  function run(cursor?: { staleBefore: string; afterId: string }) {
    const context: JobContext = {
      id: "recovery-job",
      attempt: 0,
      signal: controller.signal,
      logger: { ...noopLogger, info },
    };
    const options = { db, queue: { send } };
    if (payment) {
      return createPaymentRecoveryHandler(options)(
        {
          version: 1,
          ...(cursor
            ? { cursor: { staleBefore: cursor.staleBefore, afterPaymentId: cursor.afterId } }
            : {}),
        },
        context,
      );
    }
    return createRefundRecoveryHandler(options)(
      {
        version: 1,
        ...(cursor
          ? { cursor: { staleBefore: cursor.staleBefore, afterRefundId: cursor.afterId } }
          : {}),
      },
      context,
    );
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    controller = new AbortController();
    list.mockResolvedValue([]);
    send.mockResolvedValue("queued-job");
  });
  afterEach(() => vi.useRealTimers());

  it("uses a five-minute cutoff and finishes an empty page without enqueueing", async () => {
    await run();
    expect(list).toHaveBeenCalledExactlyOnceWith(db, {
      stale_before: new Date(cutoff),
      limit: 100,
    });
    expect(send).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith(
      { staleBefore: cutoff, candidates: 0, enqueued: 0, deduplicated: 0 },
      expect.any(String),
    );
  });

  it("queues only stored resource and merchant IDs with per-resource deduplication", async () => {
    const targets = [target(1), target(2)];
    list.mockResolvedValue(targets);
    await run();
    expect(send).toHaveBeenCalledTimes(2);
    targets.forEach((item, index) => {
      expect(send).toHaveBeenNthCalledWith(
        index + 1,
        workJob,
        { version: 1, merchantId: item.merchant_id, [payloadKey]: id(index + 1) },
        { singletonKey: id(index + 1), singletonSeconds: 60 },
      );
    });
  });

  it("counts a null queue result as deduplication and continues the page", async () => {
    list.mockResolvedValue([target(1), target(2)]);
    send.mockResolvedValueOnce(null);
    await run();
    expect(send).toHaveBeenCalledTimes(2);
    expect(info).toHaveBeenCalledWith(
      { staleBefore: cutoff, candidates: 2, enqueued: 1, deduplicated: 1 },
      expect.any(String),
    );
  });

  it("resumes from the supplied cursor without moving its cutoff", async () => {
    const staleBefore = "2026-11-23T08:00:00.000Z";
    await run({ staleBefore, afterId: id(50) });
    expect(list).toHaveBeenCalledExactlyOnceWith(db, {
      stale_before: new Date(staleBefore),
      limit: 100,
      [dbCursorKey]: id(50),
    });
  });

  it("continues a full page even when all processing jobs were already queued", async () => {
    list.mockResolvedValue(Array.from({ length: 100 }, (_, index) => target(index + 1)));
    send.mockResolvedValue(null);
    await run();
    expect(send).toHaveBeenCalledTimes(101);
    expect(send).toHaveBeenLastCalledWith(
      recoveryJob,
      { version: 1, cursor: { staleBefore: cutoff, [cursorKey]: id(100) } },
      { singletonKey: `${cutoff}:${id(100)}`, singletonSeconds: 60 },
    );
    expect(info).toHaveBeenCalledWith(
      { staleBefore: cutoff, candidates: 100, enqueued: 0, deduplicated: 100 },
      expect.any(String),
    );
  });

  it("preserves the original cutoff on subsequent continuation pages", async () => {
    const staleBefore = "2026-11-23T08:00:00.000Z";
    list.mockResolvedValue(Array.from({ length: 100 }, (_, index) => target(index + 101)));
    await run({ staleBefore, afterId: id(100) });
    expect(send).toHaveBeenLastCalledWith(
      recoveryJob,
      { version: 1, cursor: { staleBefore, [cursorKey]: id(200) } },
      { singletonKey: `${staleBefore}:${id(200)}`, singletonSeconds: 60 },
    );
  });

  it("does not schedule another page after a partial page", async () => {
    list.mockResolvedValue(Array.from({ length: 99 }, (_, index) => target(index + 1)));
    await run();
    expect(send).toHaveBeenCalledTimes(99);
    expect(send.mock.calls.every(([job]) => job === workJob)).toBe(true);
  });

  it("propagates query failures without enqueueing or reporting success", async () => {
    const error = new Error("Database unavailable");
    list.mockRejectedValue(error);
    await expect(run()).rejects.toBe(error);
    expect(send).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  it("stops the page on enqueue failure so the sweep can be retried", async () => {
    const error = new Error("Queue unavailable");
    list.mockResolvedValue([target(1), target(2), target(3)]);
    send.mockRejectedValueOnce(error);
    await expect(run()).rejects.toBe(error);
    expect(send).toHaveBeenCalledTimes(1);
    expect(info).not.toHaveBeenCalled();
  });

  it("propagates a continuation enqueue failure", async () => {
    const error = new Error("Continuation unavailable");
    list.mockResolvedValue(Array.from({ length: 100 }, (_, index) => target(index + 1)));
    send.mockImplementation(async (job) => {
      if (job === recoveryJob) throw error;
      return "queued-job";
    });
    await expect(run()).rejects.toBe(error);
    expect(send).toHaveBeenCalledTimes(101);
    expect(info).not.toHaveBeenCalled();
  });

  it("honors shutdown before querying", async () => {
    const error = new Error("Worker stopping");
    controller.abort(error);
    await expect(run()).rejects.toBe(error);
    expect(list).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("honors shutdown while the database query is in flight", async () => {
    const error = new Error("Worker stopping");
    list.mockImplementation(async () => {
      controller.abort(error);
      return [target(1)];
    });
    await expect(run()).rejects.toBe(error);
    expect(send).not.toHaveBeenCalled();
  });

  it("stops enqueueing after shutdown during a processing send", async () => {
    const error = new Error("Worker stopping");
    list.mockResolvedValue([target(1), target(2)]);
    send.mockImplementation(async () => {
      controller.abort(error);
      return "queued-job";
    });
    await expect(run()).rejects.toBe(error);
    expect(send).toHaveBeenCalledTimes(1);
    expect(info).not.toHaveBeenCalled();
  });
});
