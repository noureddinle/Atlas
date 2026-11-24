import { PaymentError, RefundError } from "@atlas/db";
import {
  type JobContext,
  noopLogger,
  PermanentJobError,
  processRefundJob,
  publishOutboxJob,
} from "@atlas/infra";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentRecoveryPendingError } from "../../src/modules/payments/errors.js";
import { createPaymentsHandler } from "../../src/modules/payments/handler.js";
import { RefundProcessingError } from "../../src/modules/refunds/errors.js";
import { createRefundsHandler } from "../../src/modules/refunds/handler.js";
import { payment, refund } from "../support/money.js";

describe.each(["payment", "refund"] as const)("%s processing job", (resource) => {
  const isPayment = resource === "payment";
  const process = vi.fn();
  const send = vi.fn();
  let controller: AbortController;

  function run() {
    const context: JobContext = {
      id: "processing-job",
      attempt: 0,
      signal: controller.signal,
      logger: noopLogger,
    };
    const options = { service: { process }, queue: { send } };
    return isPayment
      ? createPaymentsHandler(options)(
          { version: 1, merchantId: payment.merchant_id, paymentId: payment.id },
          context,
        )
      : createRefundsHandler(options)(
          { version: 1, merchantId: payment.merchant_id, refundId: refund.id },
          context,
        );
  }

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new AbortController();
    send.mockResolvedValue("queued-job");
    process.mockResolvedValue(
      isPayment
        ? { status: "recovered", paymentId: payment.id, eventsCreated: 0 }
        : { status: "succeeded", refundId: refund.id, eventsCreated: 0 },
    );
  });

  it("wakes publication when processing creates events", async () => {
    process.mockResolvedValue(
      isPayment
        ? { status: "submitted", paymentId: payment.id, eventsCreated: 1 }
        : { status: "succeeded", refundId: refund.id, eventsCreated: 2 },
    );
    await run();
    expect(send).toHaveBeenCalledExactlyOnceWith(publishOutboxJob, { version: 1 });
    expect(process.mock.calls[0]?.[1]).toBe(controller.signal);
  });

  it("finishes an event-free or already-final result without publishing duplicates", async () => {
    await run();
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps unknown provider outcomes retryable", async () => {
    const error = isPayment
      ? new PaymentRecoveryPendingError()
      : new RefundProcessingError("recovery_pending");
    process.mockRejectedValue(error);
    await expect(run()).rejects.toBe(error);
    expect(send).not.toHaveBeenCalled();
  });

  it("marks a missing resource as permanent without contacting the publisher", async () => {
    const error = isPayment
      ? new PaymentError("payment_not_found")
      : new RefundError("refund_not_found");
    process.mockRejectedValue(error);
    await expect(run()).rejects.toBeInstanceOf(PermanentJobError);
    expect(send).not.toHaveBeenCalled();
  });

  it("propagates unexpected processing errors for retry", async () => {
    const error = new Error("Database unavailable");
    process.mockRejectedValue(error);
    await expect(run()).rejects.toBe(error);
    expect(send).not.toHaveBeenCalled();
  });

  it("retries if publication cannot be queued", async () => {
    process.mockResolvedValue(
      isPayment
        ? { status: "submitted", paymentId: payment.id, eventsCreated: 1 }
        : { status: "succeeded", refundId: refund.id, eventsCreated: 1 },
    );
    send.mockResolvedValue(null);
    await expect(run()).rejects.toThrow(`Could not wake ${resource} event publication.`);
  });

  it("honors shutdown before processing", async () => {
    const error = new Error("Worker stopping");
    controller.abort(error);
    await expect(run()).rejects.toBe(error);
    expect(process).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("honors shutdown after processing and before enqueueing follow-up work", async () => {
    const error = new Error("Worker stopping");
    process.mockImplementation(async () => {
      controller.abort(error);
      return { status: "pending", eventsCreated: 1, refundId: refund.id, paymentId: payment.id };
    });
    await expect(run()).rejects.toBe(error);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("pending refund follow-up", () => {
  it("marks an unbound provider result as permanent rather than retrying it", async () => {
    const process = vi.fn().mockRejectedValue(new RefundProcessingError("result_binding_mismatch"));
    const send = vi.fn();
    await expect(
      createRefundsHandler({ service: { process }, queue: { send } })(
        { version: 1, merchantId: payment.merchant_id, refundId: refund.id },
        { id: "refund-job", attempt: 0, signal: new AbortController().signal, logger: noopLogger },
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);
    expect(send).not.toHaveBeenCalled();
  });
  it("publishes newly recorded events before scheduling recovery after 30 seconds", async () => {
    const send = vi.fn().mockResolvedValue("queued-job");
    const process = vi.fn().mockResolvedValue({
      refundId: refund.id,
      status: "pending",
      eventsCreated: 1,
    });
    const payload = { version: 1, merchantId: payment.merchant_id, refundId: refund.id } as const;
    await createRefundsHandler({ service: { process }, queue: { send } })(payload, {
      id: "refund-job",
      attempt: 0,
      signal: new AbortController().signal,
      logger: noopLogger,
    });
    expect(send).toHaveBeenNthCalledWith(1, publishOutboxJob, { version: 1 });
    expect(send).toHaveBeenNthCalledWith(2, processRefundJob, payload, { startAfter: 30 });
  });

  it("keeps a failed follow-up enqueue retryable", async () => {
    const send = vi.fn().mockResolvedValue(null);
    const process = vi.fn().mockResolvedValue({
      refundId: refund.id,
      status: "pending",
      eventsCreated: 0,
    });
    await expect(
      createRefundsHandler({ service: { process }, queue: { send } })(
        { version: 1, merchantId: payment.merchant_id, refundId: refund.id },
        { id: "refund-job", attempt: 0, signal: new AbortController().signal, logger: noopLogger },
      ),
    ).rejects.toThrow("Could not schedule refund recovery.");
  });
});
