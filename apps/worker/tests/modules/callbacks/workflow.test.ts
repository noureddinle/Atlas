import {
  type DatabaseClient,
  type DatabaseTransaction,
  InvoiceError,
  PaymentProviderCallbackError,
} from "@atlas/db";
import { dispatchMoneyRuleRunsJob } from "@atlas/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPaymentCallbacksWorkflow } from "../../../src/modules/callbacks/workflow.js";

const mocks = vi.hoisted(() => ({
  withTransaction: vi.fn(),
  claim: vi.fn(),
  acknowledge: vi.fn(),
  recordFailure: vi.fn(),
  reject: vi.fn(),
  process: vi.fn(),
  appendEvents: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  withTransaction: mocks.withTransaction,
  claimPendingPaymentProviderCallbacks: mocks.claim,
  markPaymentProviderCallbackProcessed: mocks.acknowledge,
  recordPaymentProviderCallbackFailure: mocks.recordFailure,
  rejectPaymentProviderCallback: mocks.reject,
}));

vi.mock("../../../src/modules/callbacks/processing.js", () => ({
  processPaymentCallback: mocks.process,
}));

vi.mock("../../../src/modules/callbacks/events.js", () => ({
  appendCallbackEvents: mocks.appendEvents,
}));

const db = {} as DatabaseClient;
const queue = { send: vi.fn() };
const callback = { id: 42n };
const paymentEvent = {
  id: "00000000-0000-4000-8000-000000000003",
  merchant_id: "00000000-0000-4000-8000-000000000004",
  type: "payment.succeeded",
} as const;
const paymentId = "00000000-0000-4000-8000-000000000002";
const transactions: DatabaseTransaction[] = [];
const boundaries: string[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  transactions.length = 0;
  boundaries.length = 0;

  mocks.withTransaction.mockImplementation(
    async (_db: DatabaseClient, work: (trx: DatabaseTransaction) => Promise<unknown>) => {
      const trx = {} as DatabaseTransaction;
      const index = transactions.push(trx);

      try {
        const result = await work(trx);
        boundaries.push("resolved:" + index);
        return result;
      } catch (error) {
        boundaries.push("rejected:" + index);
        throw error;
      }
    },
  );

  mocks.claim.mockResolvedValue([callback]);
  mocks.process.mockResolvedValue({ payment: { id: paymentId } });
  mocks.appendEvents.mockResolvedValue({ eventsCreated: 2, paymentEvent: null });
  queue.send.mockResolvedValue("dispatch-job-id");
  mocks.acknowledge.mockResolvedValue(undefined);
  mocks.reject.mockResolvedValue(undefined);
  mocks.recordFailure.mockResolvedValue({ processed_at: null });
});

describe("payment callback transaction boundaries", () => {
  it("acknowledges only after processing and event creation in the same transaction", async () => {
    const workflow = createPaymentCallbacksWorkflow({ db, queue });

    await expect(workflow.processNext()).resolves.toEqual({
      status: "processed",
      eventsCreated: 2,
    });

    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.claim).toHaveBeenCalledWith(transactions[0], { limit: 1 });
    expect(mocks.process).toHaveBeenCalledWith(transactions[0], callback);
    expect(mocks.appendEvents).toHaveBeenCalledWith(transactions[0], {
      payment: { id: paymentId },
    });
    expect(mocks.acknowledge).toHaveBeenCalledWith(transactions[0], {
      callback_id: callback.id,
      payment_id: paymentId,
    });
    expect(queue.send).not.toHaveBeenCalled();
    expect(mocks.process).toHaveBeenCalledBefore(mocks.appendEvents);
    expect(mocks.appendEvents).toHaveBeenCalledBefore(mocks.acknowledge);
    expect(boundaries).toEqual(["resolved:1"]);
    expect(mocks.recordFailure).not.toHaveBeenCalled();
    expect(mocks.reject).not.toHaveBeenCalled();
  });

  it.each([
    { jobId: "dispatch-job-id", status: "processed", eventsCreated: 2 },
    { jobId: null, status: "retry_scheduled", eventsCreated: 0 },
  ])(
    "returns $status after enqueueing payment rule dispatch",
    async ({ jobId, status, eventsCreated }) => {
      mocks.appendEvents.mockResolvedValue({ eventsCreated: 2, paymentEvent });
      queue.send.mockResolvedValue(jobId);

      await expect(createPaymentCallbacksWorkflow({ db, queue }).processNext()).resolves.toEqual({
        status,
        eventsCreated,
      });

      expect(queue.send).toHaveBeenCalledExactlyOnceWith(
        dispatchMoneyRuleRunsJob,
        {
          version: 1,
          merchantId: paymentEvent.merchant_id,
          sourceEventId: paymentEvent.id,
        },
        { transaction: transactions[0] },
      );

      if (jobId === null) {
        expect(mocks.acknowledge).not.toHaveBeenCalled();
        expect(boundaries).toEqual(["rejected:1", "resolved:2"]);
      } else {
        expect(queue.send).toHaveBeenCalledBefore(mocks.acknowledge);
        expect(boundaries).toEqual(["resolved:1"]);
      }
    },
  );

  it("records terminal invoice failure after the processing transaction rejects", async () => {
    mocks.process.mockRejectedValue(new InvoiceError("payment_not_eligible"));
    mocks.reject.mockImplementation(async () => {
      expect(boundaries).toEqual(["rejected:1"]);
    });
    const workflow = createPaymentCallbacksWorkflow({ db, queue });

    await expect(workflow.processNext()).resolves.toEqual({
      status: "rejected",
      eventsCreated: 0,
    });

    expect(transactions).toHaveLength(2);
    expect(transactions[1]).not.toBe(transactions[0]);
    expect(mocks.reject).toHaveBeenCalledWith(transactions[1], {
      callback_id: callback.id,
      error_code: "invoice_payment_not_eligible",
    });
    expect(boundaries).toEqual(["rejected:1", "resolved:2"]);
    expect(mocks.appendEvents).not.toHaveBeenCalled();
    expect(mocks.acknowledge).not.toHaveBeenCalled();
    expect(mocks.recordFailure).not.toHaveBeenCalled();
  });

  it.each([
    { processedAt: null, status: "retry_scheduled" },
    { processedAt: new Date("2026-11-12T10:00:00.000Z"), status: "dead_lettered" },
  ])("records $status in a separate transaction", async ({ processedAt, status }) => {
    mocks.process.mockRejectedValue(
      Object.assign(new Error("synthetic deadlock"), { code: "40P01" }),
    );
    mocks.recordFailure.mockImplementation(async () => {
      expect(boundaries).toEqual(["rejected:1"]);
      return { processed_at: processedAt };
    });
    const workflow = createPaymentCallbacksWorkflow({ db, queue });

    await expect(workflow.processNext()).resolves.toEqual({
      status,
      eventsCreated: 0,
    });

    expect(mocks.recordFailure).toHaveBeenCalledWith(transactions[1], {
      callback_id: callback.id,
      error_code: "callback_processing_failed",
    });
    expect(boundaries).toEqual(["rejected:1", "resolved:2"]);
    expect(mocks.acknowledge).not.toHaveBeenCalled();
    expect(mocks.reject).not.toHaveBeenCalled();
  });

  it("does not acknowledge when outbox creation fails", async () => {
    mocks.appendEvents.mockRejectedValue(new Error("synthetic outbox failure"));
    const workflow = createPaymentCallbacksWorkflow({ db, queue });

    await expect(workflow.processNext()).resolves.toEqual({
      status: "retry_scheduled",
      eventsCreated: 0,
    });

    expect(mocks.acknowledge).not.toHaveBeenCalled();
    expect(mocks.recordFailure).toHaveBeenCalledWith(transactions[1], {
      callback_id: callback.id,
      error_code: "callback_processing_failed",
    });
    expect(boundaries).toEqual(["rejected:1", "resolved:2"]);
  });

  it("returns stale when another worker has already finished the callback", async () => {
    mocks.process.mockRejectedValue(new InvoiceError("payment_not_eligible"));
    mocks.reject.mockRejectedValue(new PaymentProviderCallbackError("callback_not_found"));
    const workflow = createPaymentCallbacksWorkflow({ db, queue });

    await expect(workflow.processNext()).resolves.toEqual({
      status: "stale",
      eventsCreated: 0,
    });

    expect(boundaries).toEqual(["rejected:1", "rejected:2"]);
    expect(mocks.acknowledge).not.toHaveBeenCalled();
  });

  it("propagates a failure to persist the review outcome", async () => {
    const failure = new Error("synthetic failure recording unavailable");
    mocks.process.mockRejectedValue(new InvoiceError("payment_not_eligible"));
    mocks.reject.mockRejectedValue(failure);
    const workflow = createPaymentCallbacksWorkflow({ db, queue });

    await expect(workflow.processNext()).rejects.toBe(failure);

    expect(boundaries).toEqual(["rejected:1", "rejected:2"]);
    expect(mocks.acknowledge).not.toHaveBeenCalled();
  });

  it("returns idle without processing when no callback is due", async () => {
    mocks.claim.mockResolvedValue([]);
    const workflow = createPaymentCallbacksWorkflow({ db, queue });

    await expect(workflow.processNext()).resolves.toEqual({
      status: "idle",
      eventsCreated: 0,
    });

    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.process).not.toHaveBeenCalled();
    expect(mocks.acknowledge).not.toHaveBeenCalled();
    expect(boundaries).toEqual(["resolved:1"]);
  });
});
