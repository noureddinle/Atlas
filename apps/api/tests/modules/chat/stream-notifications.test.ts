import { ChatRunResponseSchema, type ChatRunStreamEvent } from "@atlas/contract";
import { ResourceChangeHub } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import type { ChatReadService, ChatRunStreamState } from "../../../src/modules/chat/reads.js";
import { createChatStreamService } from "../../../src/modules/chat/stream.js";

const target = {
  resource: "chat_run" as const,
  merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
  mode: "test" as const,
  resourceId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
};
const jobId = target.resourceId;
const at = "2026-11-14T00:00:00.000Z";
const context = null as AuthContext | null;
const snapshot = ChatRunResponseSchema.parse({
  run: {
    id: jobId,
    merchantId: target.merchantId,
    mode: "test",
    status: "queued",
    createdAt: at,
    updatedAt: at,
    startedAt: null,
    completedAt: null,
    result: null,
    failureCode: null,
  },
});
const initial: ChatRunStreamState = { snapshot, progress: null };
const completed: ChatRunStreamState = {
  snapshot: ChatRunResponseSchema.parse({
    run: {
      ...snapshot.run,
      status: "succeeded",
      startedAt: at,
      completedAt: at,
      result: { reply: "Final stored answer", citations: [], actions: [] },
    },
  }),
  progress: null,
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
  getRunStreamState = vi.fn<ChatReadService["getRunStreamState"]>().mockResolvedValue(initial),
) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  let iterator: AsyncIterator<ChatRunStreamEvent> | undefined;
  const service = createChatStreamService({ getRunStreamState, changes: hub });
  cleanups.push(async () => {
    controller.abort();
    await iterator?.return?.();
    hub.close();
  });
  return {
    hub,
    subscribe,
    getRunStreamState,
    controller,
    async open() {
      iterator = (await service.streamRun(context, jobId, controller.signal))[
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

describe("notification-backed chat subscriptions", () => {
  it("wakes immediately, emits only public data, and closes after the persisted outcome", async () => {
    const test = fixture();
    const iterator = await test.open();
    expect((await iterator.next()).value).toEqual({
      type: "chat.run.snapshot",
      data: snapshot,
    });
    expect(test.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    expect(test.getRunStreamState).toHaveBeenCalledTimes(2);
    test.getRunStreamState.mockResolvedValue(completed);
    const next = iterator.next();
    test.hub.notify(target);
    const event = (await next).value;
    expect(event).toEqual({ type: "chat.run.snapshot", data: completed.snapshot });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
    expect(test.getRunStreamState).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("avoids idle reads until the fallback and rechecks revoked session access", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    test.getRunStreamState.mockRejectedValue(
      new AppError("unauthorized", "private-jobId-diagnostic"),
    );
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(14_999);
    expect(test.getRunStreamState).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect((await next).value).toEqual({
      type: "chat.stream.error",
      data: { code: "access_denied" },
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("rereads after subscribing when run changes after preflight", async () => {
    const read = vi
      .fn<ChatReadService["getRunStreamState"]>()
      .mockResolvedValueOnce(initial)
      .mockResolvedValue(completed);
    const test = fixture(read);
    const iterator = await test.open();
    expect(test.subscribe).not.toHaveBeenCalled();
    expect((await iterator.next()).value).toEqual({
      type: "chat.run.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("retains notifications arriving during the post-subscription read", async () => {
    const read = vi.fn<ChatReadService["getRunStreamState"]>().mockResolvedValueOnce(initial);
    const test = fixture(read);
    read
      .mockImplementationOnce(async () => {
        test.hub.notify(target);
        return initial;
      })
      .mockResolvedValue(completed);
    const iterator = await test.open();
    expect((await iterator.next()).value).toEqual({
      type: "chat.run.snapshot",
      data: snapshot,
    });
    expect((await iterator.next()).value).toEqual({
      type: "chat.run.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("does not subscribe when preflight authorization fails", async () => {
    const failure = new AppError("unauthorized", "Authentication failed");
    const test = fixture(vi.fn<ChatReadService["getRunStreamState"]>().mockRejectedValue(failure));
    await expect(test.open()).rejects.toBe(failure);
    expect(test.subscribe).not.toHaveBeenCalled();
  });

  it("rejects private fields in refreshed public data", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    test.getRunStreamState.mockResolvedValue({
      ...initial,
      snapshot: { run: { ...snapshot.run, privateField: "private-secret-marker" } },
    } as unknown as ChatRunStreamState);
    const next = iterator.next();
    test.hub.notify(target);
    const event = (await next).value;
    expect(event).toEqual({ type: "chat.stream.error", data: { code: "stream_unavailable" } });
    expect(JSON.stringify(event)).not.toContain("private-secret-marker");
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("allocates no watcher when returned before its first next", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.return?.();
    expect(test.subscribe).not.toHaveBeenCalled();
    expect(test.getRunStreamState).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("releases immediately on abort while waiting=%s", async (waiting) => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const next = waiting ? iterator.next() : undefined;
    test.controller.abort();
    await test.expectClosed();
    if (next) expect((await next).done).toBe(true);
    expect(test.getRunStreamState).toHaveBeenCalledTimes(2);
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
    let finish: (value: ChatRunStreamState) => void = () => {};
    const read = vi
      .fn<ChatReadService["getRunStreamState"]>()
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

  it.each(["succeeded", "failed"] as const)(
    "does not subscribe to persisted %s",
    async (status) => {
      const current = {
        ...completed,
        snapshot: ChatRunResponseSchema.parse({
          run: {
            ...completed.snapshot.run,
            status,
            result: status === "succeeded" ? completed.snapshot.run.result : null,
            failureCode: status === "failed" ? ("chat_unavailable" as const) : null,
          },
        }),
      };
      const test = fixture(
        vi.fn<ChatReadService["getRunStreamState"]>().mockResolvedValue(current),
      );
      const iterator = await test.open();
      expect((await iterator.next()).value).toEqual({
        type: "chat.run.snapshot",
        data: current.snapshot,
      });
      expect((await iterator.next()).done).toBe(true);
      expect(test.subscribe).not.toHaveBeenCalled();
      expect(test.getRunStreamState).toHaveBeenCalledTimes(1);
    },
  );

  it("ignores unrelated merchant, mode, resource and run hints", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const next = iterator.next();
    test.hub.notify({ ...target, mode: "live" });
    test.hub.notify({ ...target, merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000003" });
    test.hub.notify({ ...target, resourceId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000004" });
    test.hub.notify({ ...target, resource: "payment" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(test.getRunStreamState).toHaveBeenCalledTimes(2);
    test.getRunStreamState.mockResolvedValue(completed);
    test.hub.notify(target);
    expect((await next).value).toEqual({
      type: "chat.run.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("wakes for cumulative progress without repeating snapshots and ends with the stored result", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const running = ChatRunResponseSchema.parse({
      ...snapshot,
      run: { ...snapshot.run, status: "running" as const, startedAt: at },
    });
    const progress = {
      type: "chat.run.progress" as const,
      data: { chatRunId: jobId, attempt: 1, sequence: 1, text: "First partial" },
    };
    test.getRunStreamState.mockResolvedValue({ snapshot: running, progress });
    const started = iterator.next();
    test.hub.notify(target);
    expect((await started).value).toEqual({ type: "chat.run.snapshot", data: running });
    expect((await iterator.next()).value).toEqual(progress);
    const newer = {
      ...progress,
      data: { ...progress.data, sequence: 2, text: "First partial, extended" },
    };
    test.getRunStreamState.mockResolvedValue({ snapshot: running, progress: newer });
    const next = iterator.next();
    test.hub.notify(target);
    expect((await next).value).toEqual(newer);
    test.getRunStreamState.mockResolvedValue({ ...completed, progress: newer });
    const final = iterator.next();
    test.hub.notify(target);
    expect((await final).value).toEqual({
      type: "chat.run.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("suppresses old progress and resets sequence ordering for a newer attempt", async () => {
    const running = ChatRunResponseSchema.parse({
      ...snapshot,
      run: { ...snapshot.run, status: "running" as const, startedAt: at },
    });
    const progress = {
      type: "chat.run.progress" as const,
      data: { chatRunId: jobId, attempt: 2, sequence: 4, text: "Current partial" },
    };
    const read = vi
      .fn<ChatReadService["getRunStreamState"]>()
      .mockResolvedValue({ snapshot: running, progress });
    const test = fixture(read);
    const iterator = await test.open();
    await iterator.next();
    expect((await iterator.next()).value).toEqual(progress);
    const next = iterator.next();
    read.mockResolvedValue({
      snapshot: running,
      progress: { ...progress, data: { ...progress.data, sequence: 3 } },
    });
    test.hub.notify(target);
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(3);
    const replacement = {
      ...progress,
      data: { ...progress.data, attempt: 3, sequence: 0, text: "" },
    };
    read.mockResolvedValue({ snapshot: running, progress: replacement });
    test.hub.notify(target);
    expect((await next).value).toEqual(replacement);
  });
});
