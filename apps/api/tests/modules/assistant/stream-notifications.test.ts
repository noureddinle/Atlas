import { AssistantJobResponseSchema, type AssistantJobStreamEvent } from "@software/contract";
import { ResourceChangeHub } from "@software/infra";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/middleware/index.js";
import type {
  AssistantJobStreamState,
  AssistantReadService,
} from "../../../src/modules/assistant/reads.js";
import { createAssistantStreamService } from "../../../src/modules/assistant/stream.js";

const target = {
  resource: "assistant_job" as const,
  merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
  mode: "test" as const,
  resourceId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
};
const jobId = target.resourceId;
const at = "2026-11-14T00:00:00.000Z";
const context = null as AuthContext | null;
const snapshot = AssistantJobResponseSchema.parse({
  job: {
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
const initial: AssistantJobStreamState = { snapshot, progress: null };
const completed: AssistantJobStreamState = {
  snapshot: AssistantJobResponseSchema.parse({
    job: {
      ...snapshot.job,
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
  getJobStreamState = vi.fn<AssistantReadService["getJobStreamState"]>().mockResolvedValue(initial),
) {
  const hub = new ResourceChangeHub();
  const subscribe = vi.spyOn(hub, "subscribe");
  const controller = new AbortController();
  let iterator: AsyncIterator<AssistantJobStreamEvent> | undefined;
  const service = createAssistantStreamService({ getJobStreamState, changes: hub });
  cleanups.push(async () => {
    controller.abort();
    await iterator?.return?.();
    hub.close();
  });
  return {
    hub,
    subscribe,
    getJobStreamState,
    controller,
    async open() {
      iterator = (await service.streamJob(context, jobId, controller.signal))[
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

describe("notification-backed assistant subscriptions", () => {
  it("wakes immediately, emits only public data, and closes after the persisted outcome", async () => {
    const test = fixture();
    const iterator = await test.open();
    expect((await iterator.next()).value).toEqual({
      type: "assistant.job.snapshot",
      data: snapshot,
    });
    expect(test.subscribe).toHaveBeenCalledExactlyOnceWith(target);
    expect(test.getJobStreamState).toHaveBeenCalledTimes(2);
    test.getJobStreamState.mockResolvedValue(completed);
    const next = iterator.next();
    test.hub.notify(target);
    const event = (await next).value;
    expect(event).toEqual({ type: "assistant.job.snapshot", data: completed.snapshot });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
    expect(test.getJobStreamState).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("avoids idle reads until the fallback and rechecks revoked session access", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    test.getJobStreamState.mockRejectedValue(
      new AppError("unauthorized", "private-jobId-diagnostic"),
    );
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(14_999);
    expect(test.getJobStreamState).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect((await next).value).toEqual({
      type: "assistant.stream.error",
      data: { code: "access_denied" },
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("rereads after subscribing when job changes after preflight", async () => {
    const read = vi
      .fn<AssistantReadService["getJobStreamState"]>()
      .mockResolvedValueOnce(initial)
      .mockResolvedValue(completed);
    const test = fixture(read);
    const iterator = await test.open();
    expect(test.subscribe).not.toHaveBeenCalled();
    expect((await iterator.next()).value).toEqual({
      type: "assistant.job.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("retains notifications arriving during the post-subscription read", async () => {
    const read = vi.fn<AssistantReadService["getJobStreamState"]>().mockResolvedValueOnce(initial);
    const test = fixture(read);
    read
      .mockImplementationOnce(async () => {
        test.hub.notify(target);
        return initial;
      })
      .mockResolvedValue(completed);
    const iterator = await test.open();
    expect((await iterator.next()).value).toEqual({
      type: "assistant.job.snapshot",
      data: snapshot,
    });
    expect((await iterator.next()).value).toEqual({
      type: "assistant.job.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("does not subscribe when preflight authorization fails", async () => {
    const failure = new AppError("unauthorized", "Authentication failed");
    const test = fixture(
      vi.fn<AssistantReadService["getJobStreamState"]>().mockRejectedValue(failure),
    );
    await expect(test.open()).rejects.toBe(failure);
    expect(test.subscribe).not.toHaveBeenCalled();
  });

  it("rejects private fields in refreshed public data", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    test.getJobStreamState.mockResolvedValue({
      ...initial,
      snapshot: { job: { ...snapshot.job, privateField: "private-secret-marker" } },
    } as unknown as AssistantJobStreamState);
    const next = iterator.next();
    test.hub.notify(target);
    const event = (await next).value;
    expect(event).toEqual({ type: "assistant.stream.error", data: { code: "stream_unavailable" } });
    expect(JSON.stringify(event)).not.toContain("private-secret-marker");
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("allocates no watcher when returned before its first next", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.return?.();
    expect(test.subscribe).not.toHaveBeenCalled();
    expect(test.getJobStreamState).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])("releases immediately on abort while waiting=%s", async (waiting) => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const next = waiting ? iterator.next() : undefined;
    test.controller.abort();
    await test.expectClosed();
    if (next) expect((await next).done).toBe(true);
    expect(test.getJobStreamState).toHaveBeenCalledTimes(2);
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
    let finish: (value: AssistantJobStreamState) => void = () => {};
    const read = vi
      .fn<AssistantReadService["getJobStreamState"]>()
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
        snapshot: AssistantJobResponseSchema.parse({
          job: {
            ...completed.snapshot.job,
            status,
            result: status === "succeeded" ? completed.snapshot.job.result : null,
            failureCode: status === "failed" ? ("assistant_unavailable" as const) : null,
          },
        }),
      };
      const test = fixture(
        vi.fn<AssistantReadService["getJobStreamState"]>().mockResolvedValue(current),
      );
      const iterator = await test.open();
      expect((await iterator.next()).value).toEqual({
        type: "assistant.job.snapshot",
        data: current.snapshot,
      });
      expect((await iterator.next()).done).toBe(true);
      expect(test.subscribe).not.toHaveBeenCalled();
      expect(test.getJobStreamState).toHaveBeenCalledTimes(1);
    },
  );

  it("ignores unrelated merchant, mode, resource and job hints", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const next = iterator.next();
    test.hub.notify({ ...target, mode: "live" });
    test.hub.notify({ ...target, merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000003" });
    test.hub.notify({ ...target, resourceId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000004" });
    test.hub.notify({ ...target, resource: "payment" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(test.getJobStreamState).toHaveBeenCalledTimes(2);
    test.getJobStreamState.mockResolvedValue(completed);
    test.hub.notify(target);
    expect((await next).value).toEqual({
      type: "assistant.job.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("wakes for cumulative progress without repeating snapshots and ends with the stored result", async () => {
    const test = fixture();
    const iterator = await test.open();
    await iterator.next();
    const running = AssistantJobResponseSchema.parse({
      ...snapshot,
      job: { ...snapshot.job, status: "running" as const, startedAt: at },
    });
    const progress = {
      type: "assistant.job.progress" as const,
      data: { assistantJobId: jobId, attempt: 1, sequence: 1, text: "First partial" },
    };
    test.getJobStreamState.mockResolvedValue({ snapshot: running, progress });
    const started = iterator.next();
    test.hub.notify(target);
    expect((await started).value).toEqual({ type: "assistant.job.snapshot", data: running });
    expect((await iterator.next()).value).toEqual(progress);
    const newer = {
      ...progress,
      data: { ...progress.data, sequence: 2, text: "First partial, extended" },
    };
    test.getJobStreamState.mockResolvedValue({ snapshot: running, progress: newer });
    const next = iterator.next();
    test.hub.notify(target);
    expect((await next).value).toEqual(newer);
    test.getJobStreamState.mockResolvedValue({ ...completed, progress: newer });
    const final = iterator.next();
    test.hub.notify(target);
    expect((await final).value).toEqual({
      type: "assistant.job.snapshot",
      data: completed.snapshot,
    });
    expect((await iterator.next()).done).toBe(true);
    await test.expectClosed();
  });

  it("suppresses old progress and resets sequence ordering for a newer attempt", async () => {
    const running = AssistantJobResponseSchema.parse({
      ...snapshot,
      job: { ...snapshot.job, status: "running" as const, startedAt: at },
    });
    const progress = {
      type: "assistant.job.progress" as const,
      data: { assistantJobId: jobId, attempt: 2, sequence: 4, text: "Current partial" },
    };
    const read = vi
      .fn<AssistantReadService["getJobStreamState"]>()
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
