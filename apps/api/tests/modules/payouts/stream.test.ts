import {
  type PayoutResponse,
  PayoutResponseSchema,
  type PayoutStreamEvent,
} from "@software/contract";
import { ResourceChangeHub } from "@software/infra";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PayoutStreamReadService } from "../../../src/modules/payouts/reads.js";
import { createPayoutStreamService } from "../../../src/modules/payouts/stream.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-15T00:00:00.000Z";
const requested = PayoutResponseSchema.parse({
  payout: {
    id,
    merchantId: id,
    walletId: id,
    accountId: id,
    mode: "test",
    status: "requested",
    amountMinor: "9007199254740993",
    feeMinor: "1",
    currency: "MAD",
    requestedAt: at,
    paidAt: null,
    updatedAt: at,
  },
});
const processing = PayoutResponseSchema.parse({
  payout: { ...requested.payout, status: "processing" },
});
const paid = PayoutResponseSchema.parse({
  payout: { ...requested.payout, status: "paid", paidAt: at },
});
const target = {
  resource: "payout" as const,
  merchantId: id,
  mode: "test" as const,
  resourceId: id,
};
const cleanups: Array<() => Promise<void>> = [];

async function open(notifications = true, snapshots: PayoutResponse[] = [requested]) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  const getSnapshot = vi.fn<PayoutStreamReadService["getSnapshot"]>();
  for (const snapshot of snapshots.slice(0, -1)) getSnapshot.mockResolvedValueOnce(snapshot);
  getSnapshot.mockResolvedValue(snapshots.at(-1) ?? requested);
  const service = createPayoutStreamService({
    getSnapshot,
    ...(notifications ? { changes: hub } : {}),
  });
  let iterator: AsyncIterator<PayoutStreamEvent> | undefined;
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

describe("payout subscriptions", () => {
  it("polls only when no notification source is configured and deduplicates unchanged snapshots", async () => {
    const { iterator, getSnapshot } = await open(false);
    expect((await iterator.next()).value).toEqual({ type: "payout.snapshot", data: requested });
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(getSnapshot).toHaveBeenCalledTimes(2);
    getSnapshot.mockResolvedValue(processing);
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await next).value).toEqual({ type: "payout.snapshot", data: processing });
    getSnapshot.mockResolvedValue(paid);
    const end = iterator.next();
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await end).value).toEqual({ type: "payout.snapshot", data: paid });
    expect((await iterator.next()).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["paid", "failed", "canceled"] as const)(
    "sends terminal %s once without subscribing",
    async (status) => {
      const snapshot = PayoutResponseSchema.parse({
        payout: { ...paid.payout, status, paidAt: status === "paid" ? at : null },
      });
      const { iterator, subscribe, getSnapshot } = await open(true, [snapshot]);
      expect((await iterator.next()).value).toEqual({ type: "payout.snapshot", data: snapshot });
      expect((await iterator.next()).done).toBe(true);
      expect(subscribe).not.toHaveBeenCalled();
      expect(getSnapshot).toHaveBeenCalledTimes(1);
    },
  );

  it("rereads on scoped notifications and closes on the persisted paid outcome", async () => {
    const f = await open();
    expect((await f.iterator.next()).value).toEqual({ type: "payout.snapshot", data: requested });
    expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    expect(f.getSnapshot).toHaveBeenCalledTimes(2);
    for (const snapshot of [processing, paid]) {
      const next = f.iterator.next();
      f.getSnapshot.mockResolvedValue(snapshot);
      f.hub.notify(target);
      expect((await next).value).toEqual({ type: "payout.snapshot", data: snapshot });
    }
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes the preflight-subscription race before sending its first snapshot", async () => {
    const f = await open(true, [requested, paid]);
    expect(f.subscribe).not.toHaveBeenCalled();
    expect((await f.iterator.next()).value).toEqual({ type: "payout.snapshot", data: paid });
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
      .mockResolvedValue(paid);
    expect((await f.iterator.next()).value).toEqual({ type: "payout.snapshot", data: requested });
    expect((await f.iterator.next()).value).toEqual({ type: "payout.snapshot", data: paid });
    expect((await f.iterator.next()).done).toBe(true);
  });

  it("coalesces duplicate hints without emitting unchanged state", async () => {
    const f = await open();
    await f.iterator.next();
    for (let i = 0; i < 100; i++) f.hub.notify(target);
    const next = f.iterator.next();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.getSnapshot).toHaveBeenCalledTimes(3);
    f.getSnapshot.mockResolvedValue(paid);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "payout.snapshot", data: paid });
  });

  it("ignores other merchants, modes, resources and payouts", async () => {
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
        type: "payout.stream.error",
        data: { code: code === "service_unavailable" ? "stream_unavailable" : "access_denied" },
      });
      expect((await f.iterator.next()).done).toBe(true);
      await f.expectClosed();
    },
  );

  it("rejects private fields in refreshed projections", async () => {
    const f = await open();
    await f.iterator.next();
    f.getSnapshot.mockResolvedValue({ ...paid, providerPayload: "private" } as PayoutResponse);
    const next = f.iterator.next();
    f.hub.notify(target);
    expect((await next).value).toEqual({
      type: "payout.stream.error",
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
