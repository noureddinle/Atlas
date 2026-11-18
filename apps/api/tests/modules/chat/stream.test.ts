import type { ChatRunResponse } from "@software/contract";
import { ChatRunResponseSchema } from "@software/contract";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatReadService } from "../../../src/modules/chat/reads.js";
import { createChatStreamService as createStreamService } from "../../../src/modules/chat/stream.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-14T00:00:00.000Z";
const queued = ChatRunResponseSchema.parse({
  run: {
    id,
    merchantId: id,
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
const running = ChatRunResponseSchema.parse({
  run: { ...queued.run, status: "running", startedAt: at },
});
const succeeded = ChatRunResponseSchema.parse({
  run: {
    ...running.run,
    status: "succeeded",
    completedAt: at,
    result: { reply: "Synthetic answer", citations: [], actions: [] },
  },
});
const failed = ChatRunResponseSchema.parse({
  run: {
    ...queued.run,
    status: "failed",
    completedAt: at,
    failureCode: "chat_unavailable",
  },
});

function createChatStreamService({ getRun }: Pick<ChatReadService, "getRun">) {
  return createStreamService({
    async getRunStreamState(context, chatRunId) {
      return {
        snapshot: await getRun(context, chatRunId),
        progress: null,
      };
    },
  });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("chat run subscriptions", () => {
  it("emits changed snapshots, reuses the authorized reader, and stops on success", async () => {
    const getRun = vi
      .fn<ChatReadService["getRun"]>()
      .mockResolvedValueOnce(queued)
      .mockResolvedValueOnce(queued)
      .mockResolvedValueOnce(running)
      .mockResolvedValueOnce(succeeded);
    const controller = new AbortController();
    const source = await createChatStreamService({ getRun }).streamRun(null, id, controller.signal);
    const iterator = source[Symbol.asyncIterator]();
    expect((await iterator.next()).value).toEqual({ type: "chat.run.snapshot", data: queued });
    let resolved = false;
    const changed = iterator.next().then((event) => {
      resolved = true;
      return event;
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(resolved).toBe(false);
    expect(getRun).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await changed).value).toEqual({ type: "chat.run.snapshot", data: running });
    const final = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await final).value).toEqual({ type: "chat.run.snapshot", data: succeeded });
    expect((await iterator.next()).done).toBe(true);
    expect(getRun).toHaveBeenCalledTimes(4);
    for (const call of getRun.mock.calls) expect(call).toEqual([null, id]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([succeeded, failed])(
    "sends a terminal $run.status run once without scheduling another read",
    async (response) => {
      const getRun = vi.fn<ChatReadService["getRun"]>().mockResolvedValue(response);
      const source = await createChatStreamService({ getRun }).streamRun(
        null,
        id,
        new AbortController().signal,
      );
      const events = [];
      for await (const event of source) events.push(event);
      expect(events).toEqual([{ type: "chat.run.snapshot", data: response }]);
      expect(getRun).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(["unauthorized", "forbidden", "not_found"] as const)(
    "propagates initial %s before opening a stream",
    async (code) => {
      const failure = new AppError(code, "synthetic access failure");
      const getRun = vi.fn<ChatReadService["getRun"]>().mockRejectedValue(failure);
      await expect(
        createChatStreamService({ getRun }).streamRun(null, id, new AbortController().signal),
      ).rejects.toBe(failure);
    },
  );

  it.each(["unauthorized", "forbidden", "not_found"] as const)(
    "closes safely when a later read returns %s",
    async (code) => {
      const getRun = vi
        .fn<ChatReadService["getRun"]>()
        .mockResolvedValueOnce(queued)
        .mockRejectedValue(new AppError(code, "synthetic-private-diagnostic"));
      const source = await createChatStreamService({ getRun }).streamRun(
        null,
        id,
        new AbortController().signal,
      );
      const iterator = source[Symbol.asyncIterator]();
      await iterator.next();
      const next = iterator.next();
      await vi.advanceTimersByTimeAsync(2000);
      const error = await next;
      expect(error.value).toEqual({
        type: "chat.stream.error",
        data: { code: "access_denied" },
      });
      expect(JSON.stringify(error.value)).not.toContain("synthetic-private-diagnostic");
      expect((await iterator.next()).done).toBe(true);
      expect(getRun).toHaveBeenCalledTimes(2);
    },
  );

  it("does not expose unexpected reader errors", async () => {
    const getRun = vi
      .fn<ChatReadService["getRun"]>()
      .mockResolvedValueOnce(queued)
      .mockRejectedValue(new Error("synthetic database details"));
    const source = await createChatStreamService({ getRun }).streamRun(
      null,
      id,
      new AbortController().signal,
    );
    const iterator = source[Symbol.asyncIterator]();
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({
      type: "chat.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("cancels waiting without changing the run or reading again", async () => {
    const getRun = vi.fn<ChatReadService["getRun"]>().mockResolvedValue(queued);
    const controller = new AbortController();
    const source = await createChatStreamService({ getRun }).streamRun(null, id, controller.signal);
    const iterator = source[Symbol.asyncIterator]();
    await iterator.next();
    const next = iterator.next();
    controller.abort();
    expect((await next).done).toBe(true);
    expect(getRun).toHaveBeenCalledTimes(1);
    expect(queued.run.status).toBe("queued");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("withholds an in-flight result after cancellation", async () => {
    let resolveRead!: (response: ChatRunResponse) => void;
    const getRun = vi
      .fn<ChatReadService["getRun"]>()
      .mockResolvedValueOnce(queued)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRead = resolve;
          }),
      );
    const controller = new AbortController();
    const source = await createChatStreamService({ getRun }).streamRun(null, id, controller.signal);
    const iterator = source[Symbol.asyncIterator]();
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    controller.abort();
    resolveRead(succeeded);
    expect((await next).done).toBe(true);
  });

  it("reconnects from the latest persisted snapshot", async () => {
    const getRun = vi
      .fn<ChatReadService["getRun"]>()
      .mockResolvedValueOnce(queued)
      .mockResolvedValueOnce(succeeded);
    const service = createChatStreamService({ getRun });
    const first = (await service.streamRun(null, id, new AbortController().signal))[
      Symbol.asyncIterator
    ]();
    expect((await first.next()).value).toEqual({ type: "chat.run.snapshot", data: queued });
    await first.return?.();
    const second = (await service.streamRun(null, id, new AbortController().signal))[
      Symbol.asyncIterator
    ]();
    expect((await second.next()).value).toEqual({
      type: "chat.run.snapshot",
      data: succeeded,
    });
    expect((await second.next()).done).toBe(true);
  });
});
