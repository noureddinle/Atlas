import {
  type HostedVerificationCaseResponse,
  HostedVerificationCaseResponseSchema,
  type VerificationCaseStreamEvent,
} from "@software/contract";
import { ResourceChangeHub } from "@software/infra";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createVerificationCaseStreamService,
  type VerificationCaseStreamServiceOptions,
} from "../../../../src/modules/verifications/cases/stream.js";
import { completed, context, id, pending, review, target } from "./stream-fixtures.js";

const cleanups: Array<() => Promise<void>> = [];
async function open(notifications = true, snapshots: HostedVerificationCaseResponse[] = [pending]) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  const get = vi.fn<VerificationCaseStreamServiceOptions["get"]>();
  for (const snapshot of snapshots.slice(0, -1)) get.mockResolvedValueOnce(snapshot);
  get.mockResolvedValue(snapshots.at(-1) ?? pending);
  const service = createVerificationCaseStreamService({
    get,
    ...(notifications ? { changes: hub } : {}),
  });
  let iterator: AsyncIterator<VerificationCaseStreamEvent> | undefined;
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
    get,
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

describe("verification case subscriptions", () => {
  it("rejects missing authentication before reading or subscribing", async () => {
    const get = vi.fn<VerificationCaseStreamServiceOptions["get"]>();
    const service = createVerificationCaseStreamService({ get });
    await expect(service.stream(null, id, new AbortController().signal)).rejects.toHaveProperty(
      "code",
      "unauthorized",
    );
    expect(get).not.toHaveBeenCalled();
  });

  it("propagates initial read failures before creating a stream", async () => {
    const get = vi
      .fn<VerificationCaseStreamServiceOptions["get"]>()
      .mockRejectedValue(new AppError("not_found", "Synthetic safe failure"));
    await expect(
      createVerificationCaseStreamService({ get }).stream(
        context,
        id,
        new AbortController().signal,
      ),
    ).rejects.toHaveProperty("code", "not_found");
  });

  it("rereads on notifications and closes after the stored outcome", async () => {
    const f = await open();
    expect((await f.iterator.next()).value).toEqual({
      type: "verification.case.snapshot",
      data: pending,
    });
    expect(f.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    expect(f.get).toHaveBeenCalledTimes(2);
    for (const snapshot of [review, completed]) {
      const next = f.iterator.next();
      f.get.mockResolvedValue(snapshot);
      f.hub.notify(target);
      expect((await next).value).toEqual({ type: "verification.case.snapshot", data: snapshot });
    }
    expect(
      f.get.mock.calls.every(
        ([actor, verificationId]) => actor === context && verificationId === id,
      ),
    ).toBe(true);
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
  });

  it.each(["completed", "verified", "rejected", "expired"] as const)(
    "sends terminal %s once without a watcher",
    async (status) => {
      const snapshot = HostedVerificationCaseResponseSchema.parse({
        verification: {
          ...completed.verification,
          kind: status === "completed" ? "kyb" : "kyc",
          status,
        },
      });
      const f = await open(true, [snapshot]);
      expect((await f.iterator.next()).value).toEqual({
        type: "verification.case.snapshot",
        data: snapshot,
      });
      expect((await f.iterator.next()).done).toBe(true);
      expect(f.subscribe).not.toHaveBeenCalled();
      expect(f.get).toHaveBeenCalledTimes(1);
    },
  );

  it("polls without notifications and suppresses unchanged snapshots", async () => {
    const f = await open(false);
    await f.iterator.next();
    const next = f.iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.get).toHaveBeenCalledTimes(2);
    f.get.mockResolvedValue(completed);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({ type: "verification.case.snapshot", data: completed });
    expect((await f.iterator.next()).done).toBe(true);
  });

  it("reconciles the preflight-subscription race before the first frame", async () => {
    const f = await open(true, [pending, completed]);
    expect(f.subscribe).not.toHaveBeenCalled();
    expect((await f.iterator.next()).value).toEqual({
      type: "verification.case.snapshot",
      data: completed,
    });
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
  });

  it("retains hints arriving during the post-subscription read", async () => {
    const f = await open();
    f.get
      .mockImplementationOnce(async () => {
        f.hub.notify(target);
        return pending;
      })
      .mockResolvedValue(completed);
    expect((await f.iterator.next()).value).toEqual({
      type: "verification.case.snapshot",
      data: pending,
    });
    expect((await f.iterator.next()).value).toEqual({
      type: "verification.case.snapshot",
      data: completed,
    });
    expect((await f.iterator.next()).done).toBe(true);
  });

  it("coalesces duplicate hints without duplicate frames", async () => {
    const f = await open();
    await f.iterator.next();
    for (let i = 0; i < 100; i++) f.hub.notify(target);
    const next = f.iterator.next();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.get).toHaveBeenCalledTimes(3);
    f.get.mockResolvedValue(completed);
    f.hub.notify(target);
    expect((await next).value).toEqual({ type: "verification.case.snapshot", data: completed });
  });

  it("ignores other merchants, environments, cases and resource kinds", async () => {
    const f = await open();
    await f.iterator.next();
    const next = f.iterator.next();
    f.hub.notify({ ...target, merchantId: id });
    f.hub.notify({ ...target, resourceId: target.merchantId });
    f.hub.notify({ ...target, providerEnvironment: "production" });
    f.hub.notify({
      resource: "payment",
      merchantId: target.merchantId,
      resourceId: id,
      mode: "test",
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(f.get).toHaveBeenCalledTimes(2);
    f.controller.abort();
    expect((await next).done).toBe(true);
  });

  it.each(["unauthorized", "forbidden", "not_found", "service_unavailable"] as const)(
    "rechecks %s on fallback and exposes a safe error",
    async (code) => {
      const f = await open();
      await f.iterator.next();
      f.get.mockRejectedValue(new AppError(code, "Private provider diagnostic"));
      const next = f.iterator.next();
      await vi.advanceTimersByTimeAsync(14999);
      expect(f.get).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect((await next).value).toEqual({
        type: "verification.case.stream.error",
        data: { code: code === "service_unavailable" ? "stream_unavailable" : "access_denied" },
      });
      expect((await f.iterator.next()).done).toBe(true);
      await f.expectClosed();
    },
  );

  it("rejects private fields in refreshed snapshots", async () => {
    const f = await open();
    await f.iterator.next();
    f.get.mockResolvedValue({ ...completed, facts: "private" } as HostedVerificationCaseResponse);
    const next = f.iterator.next();
    f.hub.notify(target);
    expect((await next).value).toEqual({
      type: "verification.case.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await f.iterator.next()).done).toBe(true);
    await f.expectClosed();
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
