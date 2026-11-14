import type { PaymentResponse, PaymentStreamEvent } from "@software/contract";
import { PaymentResponseSchema } from "@software/contract";
import { ResourceChangeHub } from "@software/infra";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentStreamReadService } from "../../../src/modules/payments/reads.js";
import { createPaymentStreamService } from "../../../src/modules/payments/stream.js";

function notified(
  getSnapshot = vi.fn<PaymentStreamReadService["getSnapshot"]>().mockResolvedValue(pending),
) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  const service = createPaymentStreamService({ getSnapshot, changes: hub });
  let iterator: AsyncIterator<PaymentStreamEvent> | undefined;
  notifierCleanups.push(async () => {
    controller.abort();
    try {
      await iterator?.return?.();
    } finally {
      hub.close();
    }
  });
  return {
    hub,
    subscribe,
    controller,
    getSnapshot,
    async open() {
      iterator = (await service.stream(null, id, controller.signal))[Symbol.asyncIterator]();
      return iterator;
    },
    async expectClosed() {
      const subscription = subscribe.mock.results[0]?.value;
      expect(subscription).toBeDefined();
      if (!subscription) throw new Error("Missing test subscription");
      await expect(
        subscription.wait({ signal: new AbortController().signal, timeoutMs: 1 }),
      ).rejects.toMatchObject({ code: "shutdown_in_progress" });
    },
  };
}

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
const notifierCleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of notifierCleanups.splice(0)) await close();
  vi.useRealTimers();
});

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

const target = {
  resource: "payment" as const,
  merchantId: id,
  mode: "test" as const,
  resourceId: id,
};

describe("notification-backed payment subscriptions", () => {
  it("refreshes immediately on a matching hint and closes after the persisted outcome", async () => {
    const fixture = notified();
    const iterator = await fixture.open();
    expect((await iterator.next()).value).toEqual({ type: "payment.snapshot", data: pending });
    expect(fixture.subscribe).toHaveBeenCalledWith(target);
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(2);
    const next = iterator.next();
    fixture.getSnapshot.mockResolvedValue(succeeded);
    fixture.hub.notify(target);
    expect((await next).value).toEqual({ type: "payment.snapshot", data: succeeded });
    expect((await iterator.next()).done).toBe(true);
    await fixture.expectClosed();
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("avoids idle reads until the fallback and rechecks revoked access", async () => {
    const fixture = notified();
    const iterator = await fixture.open();
    await iterator.next();
    const next = iterator.next();
    fixture.getSnapshot.mockRejectedValue(
      new AppError("unauthorized", "Private revocation diagnostic"),
    );
    await vi.advanceTimersByTimeAsync(14_999);
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect((await next).value).toEqual({
      type: "payment.stream.error",
      data: { code: "access_denied" },
    });
    expect((await iterator.next()).done).toBe(true);
    await fixture.expectClosed();
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(3);
  });

  it("rereads after subscribing when the payment changes after the preflight read", async () => {
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(created)
      .mockResolvedValue(succeeded);
    const fixture = notified(getSnapshot);
    const iterator = await fixture.open();
    expect(fixture.subscribe).not.toHaveBeenCalled();
    expect((await iterator.next()).value).toEqual({ type: "payment.snapshot", data: succeeded });
    expect((await iterator.next()).done).toBe(true);
    await fixture.expectClosed();
    expect(getSnapshot).toHaveBeenCalledTimes(2);
  });

  it("retains a hint arriving during the post-subscription read", async () => {
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(created);
    const fixture = notified(getSnapshot);
    getSnapshot
      .mockImplementationOnce(async () => {
        fixture.hub.notify(target);
        return created;
      })
      .mockResolvedValue(pending);
    const iterator = await fixture.open();
    expect((await iterator.next()).value).toEqual({ type: "payment.snapshot", data: created });
    expect((await iterator.next()).value).toEqual({ type: "payment.snapshot", data: pending });
    expect(getSnapshot).toHaveBeenCalledTimes(3);
  });

  it("does not subscribe when the initial authorized read fails", async () => {
    const failure = new AppError("unauthorized", "Authentication failed");
    const fixture = notified(
      vi.fn<PaymentStreamReadService["getSnapshot"]>().mockRejectedValue(failure),
    );
    await expect(fixture.open()).rejects.toBe(failure);
    expect(fixture.subscribe).not.toHaveBeenCalled();
  });

  it("validates refreshed projections and never forwards private fields", async () => {
    const fixture = notified();
    const iterator = await fixture.open();
    await iterator.next();
    fixture.getSnapshot.mockResolvedValue({
      ...pending,
      providerPayload: "private-marker",
    } as PaymentResponse);
    const next = iterator.next();
    fixture.hub.notify(target);
    const event = (await next).value;
    expect(event).toEqual({ type: "payment.stream.error", data: { code: "stream_unavailable" } });
    expect(JSON.stringify(event)).not.toContain("private-marker");
    expect((await iterator.next()).done).toBe(true);
    await fixture.expectClosed();
  });

  it("allocates no watcher if the iterable is returned before its first next", async () => {
    const fixture = notified();
    const iterator = await fixture.open();
    await iterator.return?.();
    expect(fixture.subscribe).not.toHaveBeenCalled();
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([false, true])("releases on abort while waiting=%s", async (waiting) => {
    const fixture = notified();
    const iterator = await fixture.open();
    await iterator.next();
    const next = waiting ? iterator.next() : undefined;
    fixture.controller.abort();
    await fixture.expectClosed();
    if (next) expect((await next).done).toBe(true);
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("withholds an in-flight reread and releases its watcher immediately on abort", async () => {
    let finish: (snapshot: PaymentResponse) => void = () => {};
    const getSnapshot = vi
      .fn<PaymentStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(created)
      .mockImplementationOnce(
        () =>
          new Promise<PaymentResponse>((resolve) => {
            finish = resolve;
          }),
      );
    const fixture = notified(getSnapshot);
    const iterator = await fixture.open();
    const first = iterator.next();
    try {
      fixture.controller.abort();
      await fixture.expectClosed();
    } finally {
      finish(succeeded);
    }
    expect((await first).done).toBe(true);
    expect(getSnapshot).toHaveBeenCalledTimes(2);
  });

  it("releases the watcher when a consumer returns after a snapshot", async () => {
    const fixture = notified();
    const iterator = await fixture.open();
    await iterator.next();
    await iterator.return?.();
    await fixture.expectClosed();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not allocate a watcher for an already completed collection", async () => {
    const fixture = notified(
      vi.fn<PaymentStreamReadService["getSnapshot"]>().mockResolvedValue(succeeded),
    );
    const iterator = await fixture.open();
    expect((await iterator.next()).value).toEqual({ type: "payment.snapshot", data: succeeded });
    expect((await iterator.next()).done).toBe(true);
    expect(fixture.subscribe).not.toHaveBeenCalled();
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(1);
  });

  it("ignores hints for another merchant, mode, resource or payment", async () => {
    const fixture = notified();
    const iterator = await fixture.open();
    await iterator.next();
    const next = iterator.next();
    for (const other of [
      { merchantId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" },
      { mode: "live" as const },
      { resource: "checkout_session" as const },
      { resourceId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" },
    ])
      fixture.hub.notify({ ...target, ...other });
    await vi.advanceTimersByTimeAsync(100);
    expect(fixture.getSnapshot).toHaveBeenCalledTimes(2);
    fixture.controller.abort();
    expect((await next).done).toBe(true);
    await fixture.expectClosed();
  });
});
