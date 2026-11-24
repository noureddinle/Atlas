import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRefundsProcessor } from "../../../src/modules/refunds/processing.js";
import type {
  RefundProviderResult,
  RefundsServiceOptions,
} from "../../../src/modules/refunds/types.js";
import { at, id, payment, refund, refundClaim } from "../../support/money.js";

const mocks = vi.hoisted(() => ({
  withTransaction: vi.fn(),
  lockRefundById: vi.fn(),
  claimRefundForProcessing: vi.fn(),
  recordRefundSubmission: vi.fn(),
  confirmRefundSucceeded: vi.fn(),
  confirmRefundFailed: vi.fn(),
  findPaymentById: vi.fn(),
  appendRefundEvent: vi.fn(),
  appendPaymentEvent: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  withTransaction: mocks.withTransaction,
  lockRefundById: mocks.lockRefundById,
  claimRefundForProcessing: mocks.claimRefundForProcessing,
  recordRefundSubmission: mocks.recordRefundSubmission,
  confirmRefundSucceeded: mocks.confirmRefundSucceeded,
  confirmRefundFailed: mocks.confirmRefundFailed,
  findPaymentById: mocks.findPaymentById,
}));
vi.mock("../../../src/modules/refunds/events.js", () => ({
  appendRefundEvent: mocks.appendRefundEvent,
}));
vi.mock("../../../src/modules/payments/index.js", async (original) => ({
  ...(await original<typeof import("../../../src/modules/payments/index.js")>()),
  appendPaymentEvent: mocks.appendPaymentEvent,
}));

const db = {} as DatabaseClient;
const trx = {} as DatabaseTransaction;
const payload = { version: 1, merchantId: payment.merchant_id, refundId: refund.id } as const;
const pending: RefundProviderResult = {
  status: "pending",
  refund_id: refund.id,
  merchant_id: payment.merchant_id,
  payment_id: payment.id,
  payment_provider_id: payment.payment_provider_id,
  provider_transaction_reference: "provider-payment-1",
  provider_refund_reference: "provider-refund-1",
  amount_minor: refund.amount_minor,
  currency: "MAD",
};
const submitRefund = vi.fn<RefundsServiceOptions["submitRefund"]>();
const recoverRefund = vi.fn<RefundsServiceOptions["recoverRefund"]>();
let trace: string[];
let controller: AbortController;

function processor() {
  return createRefundsProcessor({ db, submitRefund, recoverRefund });
}

beforeEach(() => {
  vi.resetAllMocks();
  trace = [];
  controller = new AbortController();
  mocks.withTransaction.mockImplementation(
    async (_db, work: (trx: DatabaseTransaction) => Promise<unknown>) => {
      trace.push("begin");
      try {
        const result = await work(trx);
        trace.push("commit");
        return result;
      } catch (error) {
        trace.push("rollback");
        throw error;
      }
    },
  );
  mocks.lockRefundById.mockResolvedValue(refund);
  mocks.claimRefundForProcessing.mockResolvedValue(refundClaim);
  mocks.recordRefundSubmission.mockResolvedValue({
    refund: { ...refund, status: "pending" },
    replayed: false,
  });
  mocks.confirmRefundSucceeded.mockResolvedValue({
    refund: { ...refund, status: "succeeded" },
    replayed: false,
  });
  mocks.confirmRefundFailed.mockResolvedValue({
    refund: { ...refund, status: "failed" },
    replayed: false,
  });
  mocks.findPaymentById.mockResolvedValue(payment);
  submitRefund.mockImplementation(async () => {
    trace.push("submit");
    return pending;
  });
  recoverRefund.mockImplementation(async () => {
    trace.push("recover");
    return pending;
  });
});

describe("refund processing recovery", () => {
  it("commits a new claim before provider submission and records its result afterwards", async () => {
    mocks.lockRefundById.mockResolvedValue({ ...refund, status: "requested" });
    mocks.claimRefundForProcessing.mockResolvedValue({ ...refundClaim, claimed: true });
    expect(await processor().process(payload, controller.signal)).toEqual({
      refundId: refund.id,
      status: "pending",
      eventsCreated: 1,
    });
    expect(trace).toEqual(["begin", "commit", "submit", "begin", "commit"]);
    expect(submitRefund).toHaveBeenCalledExactlyOnceWith(
      { ...refundClaim, claimed: true },
      controller.signal,
    );
    expect(recoverRefund).not.toHaveBeenCalled();
  });

  it.each(["processing", "pending"] as const)(
    "recovers a %s refund using its original instruction and reservation",
    async (status) => {
      const claim = { ...refundClaim, refund: { ...refund, status } };
      mocks.lockRefundById.mockResolvedValue(claim.refund);
      mocks.claimRefundForProcessing.mockResolvedValue(claim);
      await processor().process(payload, controller.signal);
      expect(trace).toEqual(["begin", "commit", "recover", "begin", "commit"]);
      expect(recoverRefund).toHaveBeenCalledExactlyOnceWith(claim, controller.signal);
      expect(submitRefund).not.toHaveBeenCalled();
    },
  );

  it("leaves unknown outcomes retryable and does not record failure or release funds", async () => {
    recoverRefund.mockResolvedValue(null);
    await expect(processor().process(payload)).rejects.toMatchObject({ code: "recovery_pending" });
    expect(submitRefund).not.toHaveBeenCalled();
    expect(mocks.recordRefundSubmission).not.toHaveBeenCalled();
    expect(mocks.confirmRefundFailed).not.toHaveBeenCalled();
    expect(mocks.confirmRefundSucceeded).not.toHaveBeenCalled();
    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(refundClaim.refund.reservation_transaction_id).toBe(id(6));
  });

  it("recovers rather than resubmits after an uncertain submission error", async () => {
    const timeout = new Error("Provider accepted the request but timed out");
    mocks.lockRefundById.mockResolvedValueOnce({ ...refund, status: "requested" });
    mocks.claimRefundForProcessing.mockResolvedValueOnce({ ...refundClaim, claimed: true });
    submitRefund.mockRejectedValueOnce(timeout);
    const service = processor();
    await expect(service.process(payload)).rejects.toBe(timeout);
    expect(await service.process(payload)).toMatchObject({ status: "pending" });
    expect(submitRefund).toHaveBeenCalledTimes(1);
    expect(recoverRefund).toHaveBeenCalledTimes(1);
    expect(submitRefund.mock.calls[0]?.[0].provider_idempotency_key).toBe(
      recoverRefund.mock.calls[0]?.[0].provider_idempotency_key,
    );
  });

  it.each([
    ["refund_id", id(100)],
    ["merchant_id", id(101)],
    ["payment_id", id(102)],
    ["payment_provider_id", 999],
    ["provider_transaction_reference", "another-payment"],
    ["amount_minor", 501n],
    ["currency", "USD"],
    ["status", "invented"],
  ])("rejects a result whose %s is not bound to the stored request", async (field, value) => {
    recoverRefund.mockResolvedValue({ ...pending, [field]: value } as RefundProviderResult);
    await expect(processor().process(payload)).rejects.toMatchObject({
      code: "result_binding_mismatch",
    });
    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.recordRefundSubmission).not.toHaveBeenCalled();
    expect(mocks.confirmRefundFailed).not.toHaveBeenCalled();
    expect(mocks.confirmRefundSucceeded).not.toHaveBeenCalled();
  });

  it("records a confirmed success and emits both refund and updated-payment events", async () => {
    recoverRefund.mockResolvedValue({ ...pending, status: "succeeded", succeeded_at: at });
    expect(await processor().process(payload)).toEqual({
      refundId: refund.id,
      status: "succeeded",
      eventsCreated: 2,
    });
    expect(mocks.confirmRefundSucceeded).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({
        refund_id: refund.id,
        provider_refund_reference: pending.provider_refund_reference,
        succeeded_at: at,
      }),
    );
    expect(mocks.appendRefundEvent).toHaveBeenCalledTimes(1);
    expect(mocks.appendPaymentEvent).toHaveBeenCalledExactlyOnceWith(trx, payment);
    expect(mocks.confirmRefundFailed).not.toHaveBeenCalled();
  });

  it("records only a definitive failure and emits its refund event", async () => {
    recoverRefund.mockResolvedValue({
      ...pending,
      status: "failed",
      failure_code: "provider_rejected",
      provider_refund_reference: null,
    });
    expect(await processor().process(payload)).toEqual({
      refundId: refund.id,
      status: "failed",
      eventsCreated: 1,
    });
    expect(mocks.confirmRefundFailed).toHaveBeenCalledWith(
      trx,
      expect.objectContaining({ failure_code: "provider_rejected" }),
    );
    expect(mocks.appendRefundEvent).toHaveBeenCalledTimes(1);
    expect(mocks.appendPaymentEvent).not.toHaveBeenCalled();
  });

  it("emits no duplicate events when recording an already applied provider result", async () => {
    mocks.recordRefundSubmission.mockResolvedValue({
      refund: { ...refund, status: "pending" },
      replayed: true,
    });
    expect(await processor().process(payload)).toMatchObject({ eventsCreated: 0 });
    expect(mocks.appendRefundEvent).not.toHaveBeenCalled();
    expect(mocks.appendPaymentEvent).not.toHaveBeenCalled();
  });

  it.each(["succeeded", "failed", "canceled"] as const)(
    "ignores a refund finalized as %s after the sweep",
    async (status) => {
      mocks.lockRefundById.mockResolvedValue({ ...refund, status });
      expect(await processor().process(payload)).toEqual({
        refundId: refund.id,
        status: "already_final",
        eventsCreated: 0,
      });
      expect(mocks.claimRefundForProcessing).not.toHaveBeenCalled();
      expect(submitRefund).not.toHaveBeenCalled();
      expect(recoverRefund).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing refund before provider I/O", async () => {
    mocks.lockRefundById.mockResolvedValue(undefined);
    await expect(processor().process(payload)).rejects.toMatchObject({ code: "refund_not_found" });
    expect(submitRefund).not.toHaveBeenCalled();
    expect(recoverRefund).not.toHaveBeenCalled();
  });

  it("does not call a provider when the claim fails to commit", async () => {
    const error = new Error("Commit failed");
    mocks.withTransaction.mockImplementationOnce(
      async (_db, work: (trx: DatabaseTransaction) => Promise<unknown>) => {
        await work(trx);
        throw error;
      },
    );
    await expect(processor().process(payload)).rejects.toBe(error);
    expect(submitRefund).not.toHaveBeenCalled();
    expect(recoverRefund).not.toHaveBeenCalled();
  });

  it("rolls back result recording if its outbox event cannot be persisted", async () => {
    const error = new Error("Outbox unavailable");
    mocks.appendRefundEvent.mockRejectedValue(error);
    await expect(processor().process(payload)).rejects.toBe(error);
    expect(trace).toEqual(["begin", "commit", "recover", "begin", "rollback"]);
  });

  it("honors cancellation before claiming a refund", async () => {
    const error = new Error("Worker stopping");
    controller.abort(error);
    await expect(processor().process(payload, controller.signal)).rejects.toBe(error);
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("honors cancellation after provider I/O before recording a result", async () => {
    const error = new Error("Worker stopping");
    recoverRefund.mockImplementation(async () => {
      controller.abort(error);
      return pending;
    });
    await expect(processor().process(payload, controller.signal)).rejects.toBe(error);
    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.recordRefundSubmission).not.toHaveBeenCalled();
  });

  it("requires submission and recovery adapters together", () => {
    expect(() => createRefundsProcessor({ db } as RefundsServiceOptions)).toThrow(
      "Refund submission and recovery must be configured.",
    );
  });
});
