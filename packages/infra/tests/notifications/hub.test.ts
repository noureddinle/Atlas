import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResourceChangeHub } from "../../src/notifications/hub.js";
import type { ResourceChangeTarget } from "../../src/notifications/types.js";

const target: ResourceChangeTarget = {
  resource: "payment",
  merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  resourceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};
let hub: ResourceChangeHub;
beforeEach(() => {
  vi.useFakeTimers();
  hub = new ResourceChangeHub();
});
afterEach(() => {
  hub.close();
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  vi.restoreAllMocks();
});
function options(timeoutMs = 1000) {
  return { signal: new AbortController().signal, timeoutMs };
}

describe("resource change hub", () => {
  it.each([
    { providerEnvironment: "production" as const },
    { merchantId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
    { resourceId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
  ])("isolates verification subscriptions by scope %j", async (different) => {
    const verification = {
      resource: "verification_case" as const,
      merchantId: target.merchantId,
      providerEnvironment: "sandbox" as const,
      resourceId: target.resourceId,
    };
    const subscription = hub.subscribe(verification);
    let resolved = false;
    const waiting = subscription.wait(options()).then(() => {
      resolved = true;
    });
    hub.notify({ ...verification, ...different });
    hub.notify(target);
    await vi.advanceTimersByTimeAsync(999);
    expect(resolved).toBe(false);
    hub.notify(verification);
    await waiting;
    expect(resolved).toBe(true);
    subscription.close();
  });

  it("retains a notification while the initial read is in progress", async () => {
    const subscription = hub.subscribe(target);
    hub.notify(target);
    await expect(subscription.wait(options())).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    subscription.close();
  });

  it("wakes an active waiter and removes its timer and abort handler", async () => {
    const subscription = hub.subscribe(target);
    const signal = new AbortController().signal;
    const remove = vi.spyOn(signal, "removeEventListener");
    const waiting = subscription.wait({ signal, timeoutMs: 1000 });
    expect(vi.getTimerCount()).toBe(1);
    hub.notify(target);
    await expect(waiting).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
    subscription.close();
  });

  it("coalesces a burst without accumulating a replay queue", async () => {
    const subscription = hub.subscribe(target);
    for (let i = 0; i < 100; i++) hub.notify(target);
    await subscription.wait(options());
    let resolved = false;
    const next = subscription.wait(options()).then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(resolved).toBe(false);
    hub.notify(target);
    await next;
    subscription.close();
  });

  it("retains a second change between waking and the next wait", async () => {
    const subscription = hub.subscribe(target);
    const first = subscription.wait(options());
    hub.notify(target);
    hub.notify(target);
    await first;
    await expect(subscription.wait(options())).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    subscription.close();
  });

  it.each([
    { resource: "checkout_session" as const },
    { resourceId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
    { merchantId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
  ])("isolates another subscription scope %j", async (different) => {
    const subscription = hub.subscribe(target);
    let resolved = false;
    const waiting = subscription.wait(options()).then(() => {
      resolved = true;
    });
    hub.notify({ ...target, ...different });
    await vi.advanceTimersByTimeAsync(999);
    expect(resolved).toBe(false);
    hub.notify(target);
    await waiting;
    subscription.close();
  });

  it("matches canonical UUIDs regardless of letter case", async () => {
    const subscription = hub.subscribe({ ...target, merchantId: target.merchantId.toUpperCase() });
    hub.notify({ ...target, resourceId: target.resourceId.toUpperCase() });
    await subscription.wait(options());
    expect(vi.getTimerCount()).toBe(0);
    subscription.close();
  });

  it("broadcasts to independent subscribers and releases each independently", async () => {
    const first = hub.subscribe(target);
    const second = hub.subscribe(target);
    first.close();
    hub.notify(target);
    await second.wait(options());
    second.close();
    const replacement = hub.subscribe(target);
    let resolved = false;
    const waiting = replacement.wait(options()).then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    replacement.close();
  });

  it("resolves on the fallback deadline and allows another wait", async () => {
    const subscription = hub.subscribe(target);
    let resolved = false;
    const waiting = subscription.wait(options()).then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    const next = subscription.wait(options());
    hub.notify(target);
    await next;
    subscription.close();
  });

  it("rejects aborts and allows reuse with a fresh signal", async () => {
    const subscription = hub.subscribe(target);
    const controller = new AbortController();
    const waiting = expect(
      subscription.wait({ signal: controller.signal, timeoutMs: 1000 }),
    ).rejects.toThrow("stop");
    controller.abort(new Error("stop"));
    await waiting;
    expect(vi.getTimerCount()).toBe(0);
    const next = subscription.wait(options());
    hub.notify(target);
    await next;
    subscription.close();
  });

  it("checks an already aborted signal before consuming a pending notification", async () => {
    const subscription = hub.subscribe(target);
    hub.notify(target);
    const controller = new AbortController();
    controller.abort(new Error("already stopped"));
    await expect(subscription.wait({ signal: controller.signal, timeoutMs: 1000 })).rejects.toThrow(
      "already stopped",
    );
    await subscription.wait(options());
    expect(vi.getTimerCount()).toBe(0);
    subscription.close();
  });

  it("rejects a concurrent wait without replacing the first", async () => {
    const subscription = hub.subscribe(target);
    const first = subscription.wait(options());
    await expect(subscription.wait(options())).rejects.toMatchObject({ code: "invalid_argument" });
    hub.notify(target);
    await first;
    subscription.close();
  });

  it.each([0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648])(
    "rejects invalid timeout %s",
    async (timeoutMs) => {
      const subscription = hub.subscribe(target);
      hub.notify(target);
      await expect(subscription.wait(options(timeoutMs))).rejects.toMatchObject({
        code: "invalid_argument",
      });
      await subscription.wait(options());
      expect(vi.getTimerCount()).toBe(0);
      subscription.close();
    },
  );

  it("closes a pending subscription idempotently and rejects later waits", async () => {
    const subscription = hub.subscribe(target);
    const waiting = expect(subscription.wait(options())).rejects.toMatchObject({
      code: "shutdown_in_progress",
    });
    subscription.close();
    subscription.close();
    await waiting;
    await expect(subscription.wait(options())).rejects.toMatchObject({
      code: "shutdown_in_progress",
    });
    hub.notify(target);
  });

  it("wakes all groups on listener reconnection, including changes between waits", async () => {
    const first = hub.subscribe(target);
    const second = hub.subscribe({ ...target, resourceId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" });
    const waiting = first.wait(options());
    hub.wakeAll();
    await waiting;
    await second.wait(options());
    first.close();
    second.close();
  });

  it("closes every subscription across groups and rejects new subscribers", async () => {
    const subscriptions = [
      hub.subscribe(target),
      hub.subscribe(target),
      hub.subscribe({ ...target, resourceId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }),
    ];
    const pending = subscriptions.map((subscription) =>
      expect(subscription.wait(options())).rejects.toMatchObject({ code: "shutdown_in_progress" }),
    );
    hub.close();
    hub.close();
    await Promise.all(pending);
    expect(() => hub.subscribe(target)).toThrow("hub is closed");
    hub.notify(target);
    hub.wakeAll();
  });

  it("wakes every active subscriber for the changed resource", async () => {
    const first = hub.subscribe(target);
    const second = hub.subscribe(target);
    const waiting = Promise.all([first.wait(options()), second.wait(options())]);
    hub.notify(target);
    await waiting;
    first.close();
    second.close();
  });
});
