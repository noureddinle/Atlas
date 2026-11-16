import {
  type SubscriptionResponse,
  SubscriptionResponseSchema,
  type SubscriptionStreamEvent,
} from "@software/contract";
import { ResourceChangeHub } from "@software/infra";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SubscriptionStreamReadService } from "../../../src/modules/subscriptions/reads.js";
import { createSubscriptionStreamService } from "../../../src/modules/subscriptions/stream.js";
import { active, context, id, pending, snapshotForStatus, target } from "./stream-fixtures.js";

const cleanups: Array<() => Promise<void>> = [];
async function open(notifications = true, snapshots: SubscriptionResponse[] = [pending]) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  const getSnapshot = vi.fn<SubscriptionStreamReadService["getSnapshot"]>();
  for (const snapshot of snapshots.slice(0, -1)) getSnapshot.mockResolvedValueOnce(snapshot);
  getSnapshot.mockResolvedValue(snapshots.at(-1) ?? pending);
  const service = createSubscriptionStreamService({
    getSnapshot,
    ...(notifications ? { changes: hub } : {}),
  });
  let iterator: AsyncIterator<SubscriptionStreamEvent> | undefined;
  cleanups.push(async () => {
    controller.abort();
    try {
      await iterator?.return?.();
    } finally {
      hub.close();
    }
  });
  iterator = (await service.stream(context, id, controller.signal))[Symbol.asyncIterator]();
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
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

describe("subscription observations", () => {
  it("rejects initial read failures before allocating an iterator", async () => {
    const getSnapshot = vi
      .fn<SubscriptionStreamReadService["getSnapshot"]>()
      .mockRejectedValue(new AppError("not_found", "Synthetic safe failure"));
    await expect(
      createSubscriptionStreamService({ getSnapshot }).stream(
        context,
        id,
        new AbortController().signal,
      ),
    ).rejects.toHaveProperty("code", "not_found");
  });

  it("emits status changes from the authorized reader", async () => {
    const f = await open();
    expect((await f.iterator.next()).value).toEqual({
      type: "subscription.snapshot",
      data: pending,
    });
    expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    const next = f.iterator.next();
    f.getSnapshot.mockResolvedValue(active);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "subscription.snapshot", data: active });
  });

  it.each(["pending", "active", "past_due", "paused", "canceled"] as const)(
    "continues observing %s for later public-field updates",
    async (status) => {
      const snapshot = snapshotForStatus(status);
      const f = await open(true, [snapshot]);
      expect((await f.iterator.next()).value).toEqual({
        type: "subscription.snapshot",
        data: snapshot,
      });
      expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
      const updated = SubscriptionResponseSchema.parse({
        subscription: { ...snapshot.subscription, metadata: { revision: "1" } },
      });
      f.getSnapshot.mockResolvedValue(updated);
      const next = f.iterator.next();
      f.hub.notify(target);
      expect((await next).value).toEqual({ type: "subscription.snapshot", data: updated });
      f.controller.abort();
      expect((await f.iterator.next()).done).toBe(true);
    },
  );

  it("polls without notifications and deduplicates unchanged snapshots", async () => {
    const f = await open(false);
    await f.iterator.next();
    const next = f.iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.getSnapshot).toHaveBeenCalledTimes(2);
    f.getSnapshot.mockResolvedValue(active);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({ type: "subscription.snapshot", data: active });
  });

  it("reconciles the preflight/subscription race before the first frame", async () => {
    const f = await open(true, [pending, active]);
    expect(f.subscribe).not.toHaveBeenCalled();
    expect((await f.iterator.next()).value).toEqual({
      type: "subscription.snapshot",
      data: active,
    });
  });

  it("retains notifications received while refreshing", async () => {
    const f = await open();
    f.getSnapshot
      .mockImplementationOnce(async () => {
        f.hub.notify(target);
        return pending;
      })
      .mockResolvedValue(active);
    expect((await f.iterator.next()).value).toEqual({
      type: "subscription.snapshot",
      data: pending,
    });
    expect((await f.iterator.next()).value).toEqual({
      type: "subscription.snapshot",
      data: active,
    });
  });

  it("coalesces duplicate hints and isolates merchant, mode, resource and ID", async () => {
    const f = await open();
    await f.iterator.next();
    const next = f.iterator.next();
    f.hub.notify({ ...target, merchantId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" });
    f.hub.notify({ ...target, resourceId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" });
    f.hub.notify({ ...target, mode: "live" });
    f.hub.notify({ ...target, resource: "payment" });
    await vi.advanceTimersByTimeAsync(100);
    expect(f.getSnapshot).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 100; i++) f.hub.notify(target);
    await vi.advanceTimersByTimeAsync(0);
    // One wakeup can resolve the waiter while another remains pending during its read.
    expect(f.getSnapshot.mock.calls.length).toBeLessThanOrEqual(4);
    f.getSnapshot.mockResolvedValue(active);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "subscription.snapshot", data: active });
  });

  it.each(["unauthorized", "forbidden", "not_found", "service_unavailable"] as const)(
    "reauthorizes on fallback and safely handles %s",
    async (code) => {
      const f = await open();
      await f.iterator.next();
      f.getSnapshot.mockRejectedValue(new AppError(code, "Private subscription diagnostic"));
      const next = f.iterator.next();
      await vi.advanceTimersByTimeAsync(14999);
      expect(f.getSnapshot).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect((await next).value).toEqual({
        type: "subscription.stream.error",
        data: { code: code === "service_unavailable" ? "stream_unavailable" : "access_denied" },
      });
      expect((await f.iterator.next()).done).toBe(true);
      await f.expectClosed();
    },
  );

  it("rejects private fields in refreshed snapshots", async () => {
    const f = await open();
    await f.iterator.next();
    f.getSnapshot.mockResolvedValue({
      ...active,
      billingDetails: "private",
    } as SubscriptionResponse);
    const next = f.iterator.next();
    f.hub.notify(target);
    expect((await next).value).toEqual({
      type: "subscription.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await f.iterator.next()).done).toBe(true);
  });

  it.each([false, true])("releases subscriptions on abort while waiting=%s", async (waiting) => {
    const f = await open();
    await f.iterator.next();
    const next = waiting ? f.iterator.next() : undefined;
    f.controller.abort();
    await f.expectClosed();
    if (next) expect((await next).done).toBe(true);
  });

  it("allocates no watcher for an unused iterator and releases on consumer return", async () => {
    const unused = await open();
    await unused.iterator.return?.();
    expect(unused.subscribe).not.toHaveBeenCalled();
    const used = await open();
    await used.iterator.next();
    await used.iterator.return?.();
    await used.expectClosed();
  });
});
