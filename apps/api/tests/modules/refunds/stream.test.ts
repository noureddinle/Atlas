import {
  type RefundResponse,
  RefundResponseSchema,
  type RefundStreamEvent,
} from "@software/contract";
import { ResourceChangeHub } from "@software/infra";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RefundStreamReadService } from "../../../src/modules/refunds/reads.js";
import { createRefundStreamService } from "../../../src/modules/refunds/stream.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-15T00:00:00.000Z";
const requested = RefundResponseSchema.parse({
  refund: {
    id,
    merchantId: id,
    paymentId: id,
    mode: "test",
    status: "requested",
    amountMinor: "9007199254740993",
    currency: "MAD",
    createdAt: at,
    updatedAt: at,
  },
});
const processing = RefundResponseSchema.parse({
  refund: { ...requested.refund, status: "processing" },
});
const pending = RefundResponseSchema.parse({ refund: { ...requested.refund, status: "pending" } });
const succeeded = RefundResponseSchema.parse({
  refund: { ...requested.refund, status: "succeeded" },
});
const target = {
  resource: "refund" as const,
  merchantId: id,
  mode: "test" as const,
  resourceId: id,
};
const cleanups: Array<() => Promise<void>> = [];

async function open(notifications = true, snapshots: RefundResponse[] = [requested]) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  const getSnapshot = vi.fn<RefundStreamReadService["getSnapshot"]>();
  for (const snapshot of snapshots.slice(0, -1)) getSnapshot.mockResolvedValueOnce(snapshot);
  getSnapshot.mockResolvedValue(snapshots.at(-1) ?? requested);
  const service = createRefundStreamService({
    getSnapshot,
    ...(notifications ? { changes: hub } : {}),
  });
  let iterator: AsyncIterator<RefundStreamEvent> | undefined;
  cleanups.push(async () => {
    controller.abort();
    try {
      await iterator?.return?.();
    } finally {
      hub.close();
    }
  });
  const source = await service.stream(null, id, controller.signal);
  iterator = source[Symbol.asyncIterator]();
  return {
    hub,
    subscribe,
    controller,
    getSnapshot,
    iterator,
    async expectClosed() {
      const subscription = subscribe.mock.results[0]?.value;
      expect(subscription).toBeDefined();
      await expect(
        subscription.wait({ signal: new AbortController().signal, timeoutMs: 1 }),
      ).rejects.toHaveProperty("code", "shutdown_in_progress");
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  for (const close of cleanups.splice(0)) await close();
  vi.useRealTimers();
});

describe("refund subscriptions", () => {
  it("keeps an already pending refund subscribed until its persisted outcome", async () => {
    const f = await open(true, [pending]);
    expect((await f.iterator.next()).value).toEqual({ type: "refund.snapshot", data: pending });
    expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    const next = f.iterator.next();
    f.getSnapshot.mockResolvedValue(succeeded);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "refund.snapshot", data: succeeded });
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
  });

  it("polls only when no notification source is configured and deduplicates unchanged snapshots", async () => {
    const { iterator, getSnapshot } = await open(false);
    expect((await iterator.next()).value).toEqual({ type: "refund.snapshot", data: requested });
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(getSnapshot).toHaveBeenCalledTimes(2);
    getSnapshot.mockResolvedValue(processing);
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await next).value).toEqual({ type: "refund.snapshot", data: processing });
    getSnapshot.mockResolvedValue(succeeded);
    const end = iterator.next();
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await end).value).toEqual({ type: "refund.snapshot", data: succeeded });
    expect((await iterator.next()).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["succeeded", "failed", "canceled"] as const)(
    "sends terminal %s once without subscribing",
    async (status) => {
      const snapshot = RefundResponseSchema.parse({
        refund: { ...succeeded.refund, status },
      });
      const { iterator, subscribe, getSnapshot } = await open(true, [snapshot]);
      expect((await iterator.next()).value).toEqual({ type: "refund.snapshot", data: snapshot });
      expect((await iterator.next()).done).toBe(true);
      expect(subscribe).not.toHaveBeenCalled();
      expect(getSnapshot).toHaveBeenCalledTimes(1);
    },
  );

  it("rereads on scoped notifications and closes on the persisted succeeded outcome", async () => {
    const f = await open();
    expect((await f.iterator.next()).value).toEqual({ type: "refund.snapshot", data: requested });
    expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    expect(f.getSnapshot).toHaveBeenCalledTimes(2);
    for (const snapshot of [processing, pending, succeeded]) {
      const next = f.iterator.next();
      f.getSnapshot.mockResolvedValue(snapshot);
      f.hub.notify(target);
      expect((await next).value).toEqual({ type: "refund.snapshot", data: snapshot });
    }
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes the preflight-subscription race before sending its first snapshot", async () => {
    const f = await open(true, [requested, succeeded]);
    expect(f.subscribe).not.toHaveBeenCalled();
    expect((await f.iterator.next()).value).toEqual({ type: "refund.snapshot", data: succeeded });
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
  });

  it("retains a hint arriving during the post-subscription read", async () => {
    const f = await open();
    f.getSnapshot
      .mockImplementationOnce(async () => {
        f.hub.notify(target);
        return requested;
      })
      .mockResolvedValue(succeeded);
    expect((await f.iterator.next()).value).toEqual({ type: "refund.snapshot", data: requested });
    expect((await f.iterator.next()).value).toEqual({ type: "refund.snapshot", data: succeeded });
    expect((await f.iterator.next()).done).toBe(true);
  });

  it("coalesces duplicate hints without emitting unchanged state", async () => {
    const f = await open();
    await f.iterator.next();
    for (let i = 0; i < 100; i++) f.hub.notify(target);
    const next = f.iterator.next();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.getSnapshot).toHaveBeenCalledTimes(3);
    f.getSnapshot.mockResolvedValue(succeeded);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "refund.snapshot", data: succeeded });
  });

  it("ignores other merchants, modes, resources and refunds", async () => {
    const f = await open();
    await f.iterator.next();
    const next = f.iterator.next();
    for (const other of [
      { merchantId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" },
      { resourceId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" },
      { mode: "live" as const },
      { resource: "payment" as const },
    ])
      f.hub.notify({ ...target, ...other });
    await vi.advanceTimersByTimeAsync(100);
    expect(f.getSnapshot).toHaveBeenCalledTimes(2);
    f.controller.abort();
    expect((await next).done).toBe(true);
  });

  it.each(["unauthorized", "forbidden", "not_found", "service_unavailable"] as const)(
    "rechecks %s on fallback and emits only a safe error",
    async (code) => {
      const f = await open();
      await f.iterator.next();
      f.getSnapshot.mockRejectedValue(new AppError(code, "Private account diagnostic"));
      const next = f.iterator.next();
      await vi.advanceTimersByTimeAsync(14_999);
      expect(f.getSnapshot).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect((await next).value).toEqual({
        type: "refund.stream.error",
        data: { code: code === "service_unavailable" ? "stream_unavailable" : "access_denied" },
      });
      expect((await f.iterator.next()).done).toBe(true);
      await f.expectClosed();
    },
  );

  it("rejects private fields in refreshed projections", async () => {
    const f = await open();
    await f.iterator.next();
    f.getSnapshot.mockResolvedValue({ ...succeeded, providerPayload: "private" } as RefundResponse);
    const next = f.iterator.next();
    f.hub.notify(target);
    expect((await next).value).toEqual({
      type: "refund.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
  });

  it.each([false, true])(
    "releases its subscription immediately on abort while waiting=%s",
    async (waiting) => {
      const f = await open();
      await f.iterator.next();
      const next = waiting ? f.iterator.next() : undefined;
      f.controller.abort();
      await f.expectClosed();
      if (next) expect((await next).done).toBe(true);
      expect(f.getSnapshot).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("releases on consumer return and allocates no watcher for an unused iterator", async () => {
    const unused = await open();
    await unused.iterator.return?.();
    expect(unused.subscribe).not.toHaveBeenCalled();
    const used = await open();
    await used.iterator.next();
    await used.iterator.return?.();
    await used.expectClosed();
  });
});
