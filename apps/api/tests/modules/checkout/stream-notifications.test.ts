import {
  PublicCheckoutSessionResponseSchema,
  type PublicCheckoutStreamEvent,
} from "@atlas/contract";
import { ResourceChangeHub } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import type {
  CheckoutStreamReadService,
  CheckoutStreamSnapshot,
} from "../../../src/modules/checkout/public.js";
import { createCheckoutStreamService } from "../../../src/modules/checkout/stream.js";

const target = {
  resource: "checkout_session" as const,
  merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
  mode: "test" as const,
  resourceId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
};
const token = `checkout_${"x".repeat(43)}`;
const context: AuthContext = {
  principal: { kind: "checkout_token", checkoutSessionId: target.resourceId, mode: "test" },
};
const snapshot = PublicCheckoutSessionResponseSchema.parse({
  checkoutSession: {
    status: "redirected",
    merchantDisplayName: "Synthetic Shop",
    amountMinor: "9007199254740993",
    currency: "MAD",
    locale: "fr",
    lineItems: [],
    expiresAt: "2000-01-01T00:00:00.000Z",
    completedAt: null,
  },
});
const initial: CheckoutStreamSnapshot = { target, snapshot };
const completed: CheckoutStreamSnapshot = {
  target,
  snapshot: {
    checkoutSession: {
      ...snapshot.checkoutSession,
      status: "complete",
      completedAt: "2026-11-14T00:00:00.000Z",
    },
  },
};
const cleanups: Array<() => Promise<void>> = [];
beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  try {
    for (const cleanup of cleanups.splice(0)) await cleanup();
  } finally {
    vi.useRealTimers();
  }
});

function fixture(
  getSnapshot = vi.fn<CheckoutStreamReadService["getSnapshot"]>().mockResolvedValue(initial),
) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  let iterator: AsyncIterator<PublicCheckoutStreamEvent> | undefined;
  const service = createCheckoutStreamService({ getSnapshot, changes: hub });
  cleanups.push(async () => {
    controller.abort();
    await iterator?.return?.();
    hub.close();
  });
  return {
    hub,
    subscribe,
    getSnapshot,
    controller,
    async open() {
      iterator = (await service.publicStream(context, token, controller.signal))[
        Symbol.asyncIterator
      ]();
      return iterator;
    },
    async expectClosed() {
      const subscription = subscribe.mock.results[0]?.value;
      expect(subscription).toBeDefined();
      await expect(
        subscription.wait({ signal: new AbortController().signal, timeoutMs: 1 }),
      ).rejects.toMatchObject({ code: "shutdown_in_progress" });
    },
  };
}

describe("notification-backed checkout subscriptions", () => {
  it("wakes immediately, emits only public data, and closes after the persisted outcome", async () => {
    const test = fixture();
    const iterator = await test.open();
    expect((await iterator.next()).value).toEqual({ type: "checkout.snapshot", data: snapshot });
    expect(test.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    expect(test.getSnapshot).toHaveBeenCalledTimes(2);
    test.getSnapshot.mockResolvedValue(completed);
    const next = iterator.next();
    test.hub.notify(target);
    const event = (await next).value;
    expect(event).toEqual({ type: "checkout.snapshot", data: completed.snapshot });
    for (const privateValue of [token, target.merchantId, target.resourceId])
      expect(JSON.stringify(event)).not.toContain(privateValue);
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
    expect(test.getSnapshot).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("avoids idle reads until the fallback and rechecks revoked token access", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    test.getSnapshot.mockRejectedValue(new AppError("unauthorized", "private-token-diagnostic"));
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(14_999);
    expect(test.getSnapshot).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect((await next).value).toEqual({
      type: "checkout.stream.error",
      data: { code: "access_denied" },
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("rereads after subscribing when checkout changes after preflight", async () => {
    const read = vi
      .fn<CheckoutStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(initial)
      .mockResolvedValue(completed);
    const test = fixture(read);
    const iterator = await test.open();
    expect(test.subscribe).not.toHaveBeenCalled();
    expect((await iterator.next()).value).toEqual({
      type: "checkout.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("retains notifications arriving during the post-subscription read", async () => {
    const read = vi.fn<CheckoutStreamReadService["getSnapshot"]>().mockResolvedValueOnce(initial);
    const test = fixture(read);
    read
      .mockImplementationOnce(async () => {
        test.hub.notify(target);
        return initial;
      })
      .mockResolvedValue(completed);
    const iterator = await test.open();
    expect((await iterator.next()).value).toEqual({ type: "checkout.snapshot", data: snapshot });
    expect((await iterator.next()).value).toEqual({
      type: "checkout.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("does not subscribe when preflight authorization fails", async () => {
    const failure = new AppError("unauthorized", "Authentication failed");
    const test = fixture(
      vi.fn<CheckoutStreamReadService["getSnapshot"]>().mockRejectedValue(failure),
    );
    await expect(test.open()).rejects.toBe(failure);
    expect(test.subscribe).not.toHaveBeenCalled();
  });

  it("rejects private fields in refreshed public data", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    test.getSnapshot.mockResolvedValue({
      ...initial,
      snapshot: { checkoutSession: { ...snapshot.checkoutSession, checkoutToken: token } },
    } as CheckoutStreamSnapshot);
    const next = iterator.next();
    test.hub.notify(target);
    const event = (await next).value;
    expect(event).toEqual({ type: "checkout.stream.error", data: { code: "stream_unavailable" } });
    expect(JSON.stringify(event)).not.toContain(token);
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("allocates no watcher when returned before its first next", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.return?.();
    expect(test.subscribe).not.toHaveBeenCalled();
    expect(test.getSnapshot).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("releases immediately on abort while waiting=%s", async (waiting) => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const next = waiting ? iterator.next() : undefined;
    test.controller.abort();
    await test.expectClosed();
    if (next) expect((await next).done).toBe(true);
    expect(test.getSnapshot).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("releases on consumer return", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    await iterator.return?.();
    await test.expectClosed();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("withholds an in-flight reread on abort and releases its subscription", async () => {
    let finish: (value: CheckoutStreamSnapshot) => void = () => {};
    const read = vi
      .fn<CheckoutStreamReadService["getSnapshot"]>()
      .mockResolvedValueOnce(initial)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const test = fixture(read);
    const iterator = await test.open();
    const next = iterator.next();
    try {
      test.controller.abort();
      await test.expectClosed();
    } finally {
      finish(completed);
    }
    expect((await next).done).toBe(true);
  });

  it.each(["complete", "expired", "canceled"] as const)(
    "does not subscribe to persisted %s",
    async (status) => {
      const current = {
        ...completed,
        snapshot: { checkoutSession: { ...completed.snapshot.checkoutSession, status } },
      };
      const test = fixture(
        vi.fn<CheckoutStreamReadService["getSnapshot"]>().mockResolvedValue(current),
      );
      const iterator = await test.open();
      expect((await iterator.next()).value).toEqual({
        type: "checkout.snapshot",
        data: current.snapshot,
      });
      expect((await iterator.next()).done).toBe(true);
      expect(test.subscribe).not.toHaveBeenCalled();
      expect(test.getSnapshot).toHaveBeenCalledTimes(1);
    },
  );

  it("ignores unrelated merchant, mode, resource and checkout hints", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const next = iterator.next();
    test.hub.notify({ ...target, mode: "live" });
    test.hub.notify({ ...target, merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000003" });
    test.hub.notify({ ...target, resourceId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000004" });
    test.hub.notify({ ...target, resource: "payment" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(test.getSnapshot).toHaveBeenCalledTimes(2);
    test.getSnapshot.mockResolvedValue(completed);
    test.hub.notify(target);
    expect((await next).value).toEqual({ type: "checkout.snapshot", data: completed.snapshot });
    expect((await iterator.next()).done).toBe(true);
  });
});
