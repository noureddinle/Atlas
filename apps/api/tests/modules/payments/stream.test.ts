import type { PaymentResponse } from "@software/contract";
import { PaymentResponseSchema } from "@software/contract";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentStreamReadService } from "../../../src/modules/payments/reads.js";
import { createPaymentStreamService } from "../../../src/modules/payments/stream.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-14T00:00:00.000Z";
const created = PaymentResponseSchema.parse({
  payment: {
    id,
    merchantId: id,
    walletId: id,
    paymentLinkId: null,
    mode: "test",
    status: "created",
    amountMinor: "9007199254740993",
    amountRefundedMinor: "0",
    currency: "MAD",
    orderRef: "synthetic-order",
    failureCode: null,
    succeededAt: null,
    createdAt: at,
    updatedAt: at,
    version: 0,
  },
});
const pending = PaymentResponseSchema.parse({
  payment: { ...created.payment, status: "pending", version: 1 },
});
const succeeded = PaymentResponseSchema.parse({
  payment: { ...pending.payment, status: "succeeded", succeededAt: at, version: 2 },
});
const collectionOutcomes = [
  succeeded,
  {
    payment: { ...pending.payment, status: "failed", failureCode: "provider_declined", version: 2 },
  },
  { payment: { ...pending.payment, status: "canceled", version: 2 } },
  {
    payment: {
      ...succeeded.payment,
      status: "refunded",
      amountRefundedMinor: succeeded.payment.amountMinor,
      version: 3,
    },
  },
  {
    payment: {
      ...succeeded.payment,
      status: "partially_refunded",
      amountRefundedMinor: "1",
      version: 3,
    },
  },
].map((snapshot) => PaymentResponseSchema.parse(snapshot));

async function open(
  getSnapshot: PaymentStreamReadService["getSnapshot"],
  controller = new AbortController(),
) {
  const source = await createPaymentStreamService({ getSnapshot }).stream(
    null,
    id,
    controller.signal,
  );
  return { iterator: source[Symbol.asyncIterator](), controller };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("payment subscriptions", () => {
  it("emits changes at the polling interval and stops after collection completes", async () => {
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(created)
      .mockResolvedValueOnce(created)
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(succeeded);
    const { iterator, controller } = await open(getSnapshot);
    expect((await iterator.next()).value).toEqual({ type: "payment.snapshot", data: created });
    let resolved = false;
    const changed = iterator.next().then((event) => {
      resolved = true;
      return event;
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(resolved).toBe(false);
    expect(getSnapshot).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await changed).value).toEqual({ type: "payment.snapshot", data: pending });
    const completed = iterator.next();
    await vi.advanceTimersByTimeAsync(4000);
    expect((await completed).value).toEqual({ type: "payment.snapshot", data: succeeded });
    expect((await iterator.next()).done).toBe(true);
    expect(getSnapshot).toHaveBeenCalledTimes(5);
    for (const call of getSnapshot.mock.calls) expect(call).toEqual([null, id, controller.signal]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(collectionOutcomes)(
    "sends an existing $payment.status snapshot once and closes",
    async (snapshot) => {
      const getSnapshot = vi
        .fn<PaymentStreamReadService["getSnapshot"]>()
        .mockResolvedValue(snapshot);
      const { iterator } = await open(getSnapshot);
      expect((await iterator.next()).value).toEqual({ type: "payment.snapshot", data: snapshot });
      expect((await iterator.next()).done).toBe(true);
      expect(getSnapshot).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("emits a newer payment version even when its status is unchanged", async () => {
    const updated = { payment: { ...pending.payment, version: 2 } };
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(updated);
    const { iterator } = await open(getSnapshot);
    try {
      await iterator.next();
      const changed = iterator.next();
      await vi.advanceTimersByTimeAsync(2000);
      expect((await changed).value).toEqual({ type: "payment.snapshot", data: updated });
    } finally {
      await iterator.return?.();
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["unauthorized", "forbidden", "not_found", "service_unavailable"] as const)(
    "propagates initial %s before opening the stream",
    async (code) => {
      const error = new AppError(code, "Synthetic safe initial failure");
      const getSnapshot = vi.fn<PaymentStreamReadService["getSnapshot"]>().mockRejectedValue(error);
      await expect(open(getSnapshot)).rejects.toBe(error);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(["unauthorized", "forbidden", "not_found"] as const)(
    "closes safely after access changes to %s",
    async (code) => {
      const getSnapshot = vi
        .fn<PaymentStreamReadService["getSnapshot"]>()
        .mockResolvedValueOnce(pending)
        .mockRejectedValue(new AppError(code, "Private diagnostic"));
      const { iterator } = await open(getSnapshot);
      await iterator.next();
      const next = iterator.next();
      await vi.advanceTimersByTimeAsync(2000);
      expect((await next).value).toEqual({
        type: "payment.stream.error",
        data: { code: "access_denied" },
      });
      expect((await iterator.next()).done).toBe(true);
      expect(getSnapshot).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("redacts unexpected read failures after streaming starts", async () => {
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(pending)
      .mockRejectedValue(new Error("Private SQL diagnostic"));
    const { iterator } = await open(getSnapshot);
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({
      type: "payment.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("rejects private fields in later snapshots rather than forwarding them", async () => {
    const invalid = { ...pending, providerPayload: "Private provider diagnostic" };
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(pending)
      .mockResolvedValue(invalid);
    const { iterator } = await open(getSnapshot);
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({
      type: "payment.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("does not read when already cancelled", async () => {
    const getSnapshot = vi.fn<PaymentStreamReadService["getSnapshot"]>();
    const controller = new AbortController();
    controller.abort();
    await expect(open(getSnapshot, controller)).rejects.toThrow();
    expect(getSnapshot).not.toHaveBeenCalled();
  });

  it("withholds the initial snapshot when cancelled before iteration", async () => {
    const getSnapshot = vi.fn<PaymentStreamReadService["getSnapshot"]>().mockResolvedValue(pending);
    const { iterator, controller } = await open(getSnapshot);
    controller.abort();
    expect((await iterator.next()).done).toBe(true);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels polling without another read or changing the payment", async () => {
    const getSnapshot = vi.fn<PaymentStreamReadService["getSnapshot"]>().mockResolvedValue(pending);
    const { iterator, controller } = await open(getSnapshot);
    await iterator.next();
    const next = iterator.next();
    controller.abort();
    expect((await next).done).toBe(true);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(pending.payment.status).toBe("pending");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("withholds an in-flight result after cancellation", async () => {
    let resolveRead!: (snapshot: PaymentResponse) => void;
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(pending)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRead = resolve;
          }),
      );
    const { iterator, controller } = await open(getSnapshot);
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    controller.abort();
    resolveRead(succeeded);
    expect((await next).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not keep polling after the consumer returns", async () => {
    const getSnapshot = vi.fn<PaymentStreamReadService["getSnapshot"]>().mockResolvedValue(pending);
    const { iterator } = await open(getSnapshot);
    await iterator.next();
    await iterator.return?.();
    await vi.advanceTimersByTimeAsync(4000);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reconnects from the latest persisted snapshot", async () => {
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(succeeded);
    const first = await open(getSnapshot);
    expect((await first.iterator.next()).value).toEqual({
      type: "payment.snapshot",
      data: pending,
    });
    await first.iterator.return?.();
    const second = await open(getSnapshot);
    expect((await second.iterator.next()).value).toEqual({
      type: "payment.snapshot",
      data: succeeded,
    });
    expect((await second.iterator.next()).done).toBe(true);
  });
});
