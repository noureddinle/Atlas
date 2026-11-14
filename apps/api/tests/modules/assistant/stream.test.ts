import type { AssistantJobResponse } from "@software/contract";
import { AssistantJobResponseSchema } from "@software/contract";
import { AppError } from "@software/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssistantReadService } from "../../../src/modules/assistant/reads.js";
import {
  createAssistantStreamService as createStreamService,
} from "../../../src/modules/assistant/stream.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-14T00:00:00.000Z";
const queued = AssistantJobResponseSchema.parse({
  job: {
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
const running = AssistantJobResponseSchema.parse({
  job: { ...queued.job, status: "running", startedAt: at },
});
const succeeded = AssistantJobResponseSchema.parse({
  job: {
    ...running.job,
    status: "succeeded",
    completedAt: at,
    result: { reply: "Synthetic answer", citations: [], actions: [] },
  },
});
const failed = AssistantJobResponseSchema.parse({
  job: {
    ...queued.job,
    status: "failed",
    completedAt: at,
    failureCode: "assistant_unavailable",
  },
});

function createAssistantStreamService({
  getJob,
}: Pick<AssistantReadService, "getJob">) {
  return createStreamService({
    async getJobStreamState(context, assistantJobId) {
      return {
        snapshot: await getJob(context, assistantJobId),
        progress: null,
      };
    },
  });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("assistant job subscriptions", () => {
  it("emits changed snapshots, reuses the authorized reader, and stops on success", async () => {
    const getJob = vi
      .fn<AssistantReadService["getJob"]>()
      .mockResolvedValueOnce(queued)
      .mockResolvedValueOnce(queued)
      .mockResolvedValueOnce(running)
      .mockResolvedValueOnce(succeeded);
    const controller = new AbortController();
    const source = await createAssistantStreamService({ getJob }).streamJob(
      null,
      id,
      controller.signal,
    );
    const iterator = source[Symbol.asyncIterator]();
    expect((await iterator.next()).value).toEqual({ type: "assistant.job.snapshot", data: queued });
    let resolved = false;
    const changed = iterator.next().then((event) => {
      resolved = true;
      return event;
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(resolved).toBe(false);
    expect(getJob).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await changed).value).toEqual({ type: "assistant.job.snapshot", data: running });
    const final = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await final).value).toEqual({ type: "assistant.job.snapshot", data: succeeded });
    expect((await iterator.next()).done).toBe(true);
    expect(getJob).toHaveBeenCalledTimes(4);
    for (const call of getJob.mock.calls) expect(call).toEqual([null, id]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([succeeded, failed])(
    "sends a terminal $job.status job once without scheduling another read",
    async (response) => {
      const getJob = vi.fn<AssistantReadService["getJob"]>().mockResolvedValue(response);
      const source = await createAssistantStreamService({ getJob }).streamJob(
        null,
        id,
        new AbortController().signal,
      );
      const events = [];
      for await (const event of source) events.push(event);
      expect(events).toEqual([{ type: "assistant.job.snapshot", data: response }]);
      expect(getJob).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(["unauthorized", "forbidden", "not_found"] as const)(
    "propagates initial %s before opening a stream",
    async (code) => {
      const failure = new AppError(code, "synthetic access failure");
      const getJob = vi.fn<AssistantReadService["getJob"]>().mockRejectedValue(failure);
      await expect(
        createAssistantStreamService({ getJob }).streamJob(null, id, new AbortController().signal),
      ).rejects.toBe(failure);
    },
  );

  it.each(["unauthorized", "forbidden", "not_found"] as const)(
    "closes safely when a later read returns %s",
    async (code) => {
      const getJob = vi
        .fn<AssistantReadService["getJob"]>()
        .mockResolvedValueOnce(queued)
        .mockRejectedValue(new AppError(code, "synthetic-private-diagnostic"));
      const source = await createAssistantStreamService({ getJob }).streamJob(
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
        type: "assistant.stream.error",
        data: { code: "access_denied" },
      });
      expect(JSON.stringify(error.value)).not.toContain("synthetic-private-diagnostic");
      expect((await iterator.next()).done).toBe(true);
      expect(getJob).toHaveBeenCalledTimes(2);
    },
  );

  it("does not expose unexpected reader errors", async () => {
    const getJob = vi
      .fn<AssistantReadService["getJob"]>()
      .mockResolvedValueOnce(queued)
      .mockRejectedValue(new Error("synthetic database details"));
    const source = await createAssistantStreamService({ getJob }).streamJob(
      null,
      id,
      new AbortController().signal,
    );
    const iterator = source[Symbol.asyncIterator]();
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await next).value).toEqual({
      type: "assistant.stream.error",
      data: { code: "stream_unavailable" },
    });
    expect((await iterator.next()).done).toBe(true);
  });

  it("cancels waiting without changing the job or reading again", async () => {
    const getJob = vi.fn<AssistantReadService["getJob"]>().mockResolvedValue(queued);
    const controller = new AbortController();
    const source = await createAssistantStreamService({ getJob }).streamJob(
      null,
      id,
      controller.signal,
    );
    const iterator = source[Symbol.asyncIterator]();
    await iterator.next();
    const next = iterator.next();
    controller.abort();
    expect((await next).done).toBe(true);
    expect(getJob).toHaveBeenCalledTimes(1);
    expect(queued.job.status).toBe("queued");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("withholds an in-flight result after cancellation", async () => {
    let resolveRead!: (response: AssistantJobResponse) => void;
    const getJob = vi
      .fn<AssistantReadService["getJob"]>()
      .mockResolvedValueOnce(queued)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRead = resolve;
          }),
      );
    const controller = new AbortController();
    const source = await createAssistantStreamService({ getJob }).streamJob(
      null,
      id,
      controller.signal,
    );
    const iterator = source[Symbol.asyncIterator]();
    await iterator.next();
    const next = iterator.next();
    await vi.advanceTimersByTimeAsync(2000);
    controller.abort();
    resolveRead(succeeded);
    expect((await next).done).toBe(true);
  });

  it("reconnects from the latest persisted snapshot", async () => {
    const getJob = vi
      .fn<AssistantReadService["getJob"]>()
      .mockResolvedValueOnce(queued)
      .mockResolvedValueOnce(succeeded);
    const service = createAssistantStreamService({ getJob });
    const first = (await service.streamJob(null, id, new AbortController().signal))[
      Symbol.asyncIterator
    ]();
    expect((await first.next()).value).toEqual({ type: "assistant.job.snapshot", data: queued });
    await first.return?.();
    const second = (await service.streamJob(null, id, new AbortController().signal))[
      Symbol.asyncIterator
    ]();
    expect((await second.next()).value).toEqual({
      type: "assistant.job.snapshot",
      data: succeeded,
    });
    expect((await second.next()).done).toBe(true);
  });
});
