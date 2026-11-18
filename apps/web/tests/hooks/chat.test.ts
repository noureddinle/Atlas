// @vitest-environment happy-dom
// TanStack Query disables interval refetching when `window` is absent, so polling needs a DOM.
import { ChatRunResponseSchema } from "@software/contract";
import { QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../../src/api/errors";
import { chatRunOptions, chatRunPollDelay } from "../../src/hooks/chat/index";
import { chatRun, ids, tokens } from "../support/fixtures";
import { apiError, createFakeFetch, json } from "../support/http";
import { createTestRuntime, signIn } from "../support/runtime";

const scope = { sessionId: ids.sessionOne, merchantId: ids.merchantA, mode: "test" } as const;

function observe(responses: (() => Response)[]) {
  const { fetch, requests } = createFakeFetch(() => {
    const next = responses.shift();
    if (!next) throw new Error("Unexpected poll");
    return next();
  });
  const runtime = createTestRuntime(fetch);
  signIn(runtime, ids.sessionOne, tokens.one);
  const observer = new QueryObserver(
    runtime.queryClient,
    chatRunOptions({ client: runtime.client, sessions: runtime.sessions }, scope, ids.chatRun),
  );
  const unsubscribe = observer.subscribe(() => undefined);
  return { requests, observer, unsubscribe };
}

describe("chat run polling", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("polls while queued or running and stops on a terminal status", async () => {
    const { requests, observer, unsubscribe } = observe([
      () => json(200, { run: chatRun("queued") }),
      () => json(200, { run: chatRun("running") }),
      () => json(200, { run: chatRun("succeeded") }),
    ]);

    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(requests).toHaveLength(3);
    expect(observer.getCurrentResult().data?.run.status).toBe("succeeded");

    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toHaveLength(3);
    unsubscribe();
  });

  it("stops when access is lost", async () => {
    const { requests, observer, unsubscribe } = observe([
      () => json(200, { run: chatRun("running") }),
      () => apiError(403, "forbidden"),
    ]);

    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(requests).toHaveLength(2);
    expect(observer.getCurrentResult().error?.name).toBe("ApiError");

    await vi.advanceTimersByTimeAsync(60_000);
    // 403 is final: no retries and no further polls.
    expect(requests).toHaveLength(2);
    unsubscribe();
  });
});

describe("chat poll delay", () => {
  const running = ChatRunResponseSchema.parse({ run: chatRun("running") });
  const base = { data: running, error: null, dataUpdateCount: 1, errorUpdateCount: 0 };

  it("backs off on a bounded schedule and then stops", () => {
    expect(chatRunPollDelay(base)).toBe(2_000);
    expect(chatRunPollDelay({ ...base, dataUpdateCount: 40 })).toBe(5_000);
    expect(chatRunPollDelay({ ...base, dataUpdateCount: 100 })).toBe(10_000);
    expect(chatRunPollDelay({ ...base, dataUpdateCount: 138 })).toBe(false);
  });

  it("continues through transient failures, honouring a readable Retry-After", () => {
    expect(chatRunPollDelay({ ...base, error: new NetworkError("chatRunsGet") })).toBe(2_000);
    const limited = new ApiError({
      status: 429,
      code: "rate_limited",
      message: "Slow down.",
      operationId: "chatRunsGet",
      retryAfterMs: 9_000,
    });
    expect(chatRunPollDelay({ ...base, error: limited })).toBe(9_000);
  });
});
