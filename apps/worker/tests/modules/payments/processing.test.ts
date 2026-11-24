import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentRecoveryPendingError } from "../../../src/modules/payments/errors.js";
import { createPaymentsProcessor } from "../../../src/modules/payments/processing.js";
import type { PaymentsServiceOptions } from "../../../src/modules/payments/types.js";
import { payment, paymentClaim } from "../../support/money.js";

const mocks = vi.hoisted(() => ({
  withTransaction: vi.fn(),
  lockPaymentById: vi.fn(),
  claimPaymentForProcessing: vi.fn(),
  appendPaymentEvent: vi.fn(),
}));
vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  withTransaction: mocks.withTransaction,
  lockPaymentById: mocks.lockPaymentById,
  claimPaymentForProcessing: mocks.claimPaymentForProcessing,
}));
vi.mock("../../../src/modules/payments/events.js", () => ({
  appendPaymentEvent: mocks.appendPaymentEvent,
}));

const db = {} as DatabaseClient;
const trx = {} as DatabaseTransaction;
const payload = { version: 1, merchantId: payment.merchant_id, paymentId: payment.id } as const;
const submitPayment = vi.fn<PaymentsServiceOptions["submitPayment"]>();
const recoverPayment = vi.fn<PaymentsServiceOptions["recoverPayment"]>();
let trace: string[];
let controller: AbortController;

function processor() {
  return createPaymentsProcessor({ db, submitPayment, recoverPayment });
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
  mocks.lockPaymentById.mockResolvedValue(payment);
  mocks.claimPaymentForProcessing.mockResolvedValue(paymentClaim);
  mocks.appendPaymentEvent.mockImplementation(async () => {
    trace.push("event");
  });
  submitPayment.mockImplementation(async () => {
    trace.push("submit");
  });
  recoverPayment.mockImplementation(async () => {
    trace.push("recover");
    return true;
  });
});
afterEach(() => vi.restoreAllMocks());

describe("payment processing recovery", () => {
  it("commits a newly claimed payment and its event before submitting to the provider", async () => {
    mocks.lockPaymentById.mockResolvedValue({ ...payment, status: "created" });
    mocks.claimPaymentForProcessing.mockResolvedValue({ ...paymentClaim, claimed: true });
    expect(await processor().process(payload, controller.signal)).toEqual({
      status: "submitted",
      paymentId: payment.id,
      eventsCreated: 1,
    });
    expect(trace).toEqual(["begin", "event", "commit", "submit"]);
    expect(submitPayment).toHaveBeenCalledExactlyOnceWith(
      { ...paymentClaim, claimed: true },
      controller.signal,
    );
    expect(recoverPayment).not.toHaveBeenCalled();
  });

  it("recovers an existing claim with the stored instruction and emits no duplicate event", async () => {
    expect(await processor().process(payload, controller.signal)).toEqual({
      status: "recovered",
      paymentId: payment.id,
      eventsCreated: 0,
    });
    expect(trace).toEqual(["begin", "commit", "recover"]);
    expect(recoverPayment).toHaveBeenCalledExactlyOnceWith(paymentClaim, controller.signal);
    expect(submitPayment).not.toHaveBeenCalled();
    expect(mocks.appendPaymentEvent).not.toHaveBeenCalled();
  });

  it("keeps an unknown provider outcome retryable without issuing a new charge", async () => {
    recoverPayment.mockResolvedValue(false);
    await expect(processor().process(payload)).rejects.toBeInstanceOf(PaymentRecoveryPendingError);
    expect(submitPayment).not.toHaveBeenCalled();
    expect(mocks.appendPaymentEvent).not.toHaveBeenCalled();
    expect(mocks.withTransaction).toHaveBeenCalledTimes(1);
  });

  it("recovers the same instruction after submission times out", async () => {
    const timeout = new Error("Provider timed out after accepting the instruction");
    mocks.lockPaymentById.mockResolvedValueOnce({ ...payment, status: "created" });
    mocks.claimPaymentForProcessing.mockResolvedValueOnce({ ...paymentClaim, claimed: true });
    submitPayment.mockRejectedValueOnce(timeout);
    const service = processor();
    await expect(service.process(payload)).rejects.toBe(timeout);
    expect(await service.process(payload)).toMatchObject({ status: "recovered" });
    expect(submitPayment).toHaveBeenCalledTimes(1);
    expect(recoverPayment).toHaveBeenCalledTimes(1);
    expect(submitPayment.mock.calls[0]?.[0].provider_idempotency_key).toBe(
      recoverPayment.mock.calls[0]?.[0].provider_idempotency_key,
    );
    expect(mocks.appendPaymentEvent).toHaveBeenCalledTimes(1);
  });

  it.each(["succeeded", "failed", "canceled", "refunded", "partially_refunded"] as const)(
    "ignores a payment that became %s before the processing job ran",
    async (status) => {
      mocks.lockPaymentById.mockResolvedValue({ ...payment, status });
      expect(await processor().process(payload)).toEqual({
        status: "already_final",
        paymentId: payment.id,
        eventsCreated: 0,
      });
      expect(mocks.claimPaymentForProcessing).not.toHaveBeenCalled();
      expect(submitPayment).not.toHaveBeenCalled();
      expect(recoverPayment).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing payment before contacting the provider", async () => {
    mocks.lockPaymentById.mockResolvedValue(undefined);
    await expect(processor().process(payload)).rejects.toMatchObject({ code: "payment_not_found" });
    expect(submitPayment).not.toHaveBeenCalled();
    expect(recoverPayment).not.toHaveBeenCalled();
  });

  it("does not submit if persisting the claim event fails", async () => {
    const error = new Error("Outbox unavailable");
    mocks.claimPaymentForProcessing.mockResolvedValue({ ...paymentClaim, claimed: true });
    mocks.appendPaymentEvent.mockRejectedValue(error);
    await expect(processor().process(payload)).rejects.toBe(error);
    expect(trace).toEqual(["begin", "rollback"]);
    expect(submitPayment).not.toHaveBeenCalled();
  });

  it("does not contact a provider if committing the claim fails", async () => {
    const error = new Error("Commit failed");
    mocks.withTransaction.mockImplementationOnce(
      async (_db, work: (trx: DatabaseTransaction) => Promise<unknown>) => {
        await work(trx);
        throw error;
      },
    );
    await expect(processor().process(payload)).rejects.toBe(error);
    expect(submitPayment).not.toHaveBeenCalled();
    expect(recoverPayment).not.toHaveBeenCalled();
  });

  it("honors cancellation before opening a transaction", async () => {
    const error = new Error("Worker stopping");
    controller.abort(error);
    await expect(processor().process(payload, controller.signal)).rejects.toBe(error);
    expect(mocks.withTransaction).not.toHaveBeenCalled();
  });

  it("honors cancellation after the claim commits and before provider I/O", async () => {
    const error = new Error("Worker stopping");
    mocks.withTransaction.mockImplementationOnce(
      async (_db, work: (trx: DatabaseTransaction) => Promise<unknown>) => {
        const result = await work(trx);
        controller.abort(error);
        return result;
      },
    );
    await expect(processor().process(payload, controller.signal)).rejects.toBe(error);
    expect(submitPayment).not.toHaveBeenCalled();
    expect(recoverPayment).not.toHaveBeenCalled();
  });

  it("requires both submission and recovery adapters", () => {
    expect(() => createPaymentsProcessor({ db } as PaymentsServiceOptions)).toThrow(
      "Payment submission and recovery must be configured.",
    );
  });
});
