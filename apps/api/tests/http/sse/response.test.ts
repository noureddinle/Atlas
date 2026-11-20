import { type ClientRequest, get } from "node:http";
import { sleep } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type SseResponseOptions, sendSseEvents } from "../../../src/http/sse/index.js";
import { apiErrorHandler } from "../../../src/plugins/index.js";
import { configureTestSse } from "../../support/sse.js";

type Event =
  | { type: "fixture.snapshot"; data: { text: string } }
  | { type: "fixture.error"; data: { code: "stream_unavailable" } };

const snapshot: Event = { type: "fixture.snapshot", data: { text: "سلام\nSynthetic answer" } };
const failure: Event = { type: "fixture.error", data: { code: "stream_unavailable" } };
const apps: ReturnType<typeof Fastify>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const app = Fastify({ logger: false });
  configureTestSse(app);
  apps.push(app);
  app.setErrorHandler(apiErrorHandler);
  const shutdown = new AbortController();
  app.addHook("preClose", async () => {
    shutdown.abort();
  });
  app.addHook("preHandler", async (_request, reply) => {
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  const open = vi.fn<SseResponseOptions<Event>["open"]>(async () =>
    (async function* () {
      yield snapshot;
    })(),
  );
  const closed = vi.fn();
  const listeners: { before?: number; after?: number } = {};
  app.get("/events", async (request, reply) => {
    listeners.before = reply.raw.listenerCount("close");
    try {
      await sendSseEvents<Event>(request, reply, {
        open,
        failure,
        shutdownSignal: shutdown.signal,
      });
    } finally {
      listeners.after = reply.raw.listenerCount("close");
      closed();
    }
  });
  await app.ready();
  return { app, open, closed, listeners };
}

function events(body: string) {
  return body
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const data = block.split("\n").find((line) => line.startsWith("data: "));
      const event = JSON.parse(data?.slice(6) ?? "") as Event;
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

function waitForCancellation(signal: AbortSignal, finished: () => void) {
  return (async function* () {
    try {
      yield snapshot;
      await sleep(120_000, signal);
    } finally {
      finished();
    }
  })();
}

async function firstFrame(origin: string) {
  let request: ClientRequest | undefined;
  try {
    const frame = await new Promise<string>((resolve, reject) => {
      request = get(`${origin}/events`, (response) => {
        response.on("error", () => {});
        response.once("data", (chunk: Buffer) => resolve(chunk.toString("utf8")));
      });
      request.on("error", reject);
      request.setTimeout(2000, () => request?.destroy(new Error("Test SSE response timed out")));
    });
    if (!request) throw new Error("Missing HTTP request");
    return { request, frame };
  } catch (error) {
    request?.destroy();
    throw error;
  }
}

describe("Fastify SSE adapter", () => {
  it("streams envelopes, preserves middleware headers, and closes after completion", async () => {
    const { app, open, closed } = await setup();
    const response = await app.inject("/events");
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-accel-buffering"]).toBe("no");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(events(response.body)).toEqual([snapshot]);
    expect(open).toHaveBeenCalledWith(expect.any(AbortSignal));
    await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
  });

  it.each([
    ["unauthorized", 401],
    ["forbidden", 403],
    ["not_found", 404],
    ["service_unavailable", 503],
  ] as const)(
    "returns initial %s as JSON and releases its close listener",
    async (code, status) => {
      const { app, open, closed, listeners } = await setup();
      open.mockRejectedValue(new AppError(code, "Synthetic safe error"));
      const response = await app.inject("/events");
      expect(response.statusCode).toBe(status);
      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.json()).toHaveProperty("error.code", code);
      expect(response.body).not.toContain("event:");
      expect(closed).toHaveBeenCalledTimes(1);
      expect(listeners.after).toBe(listeners.before);
    },
  );

  it("redacts an unexpected failure before streaming starts", async () => {
    const { app, open } = await setup();
    open.mockRejectedValue(new Error("Private SQL diagnostic"));
    const response = await app.inject("/events");
    expect(response.statusCode).toBe(500);
    expect(response.json()).toHaveProperty("error.code", "internal_error");
    expect(response.body).not.toContain("Private SQL diagnostic");
    expect(response.body).not.toContain("event:");
  });

  it("sends only the supplied safe failure when an open iterator throws", async () => {
    const { app, open } = await setup();
    const finished = vi.fn();
    open.mockImplementation(async () =>
      (async function* () {
        try {
          yield snapshot;
          throw new Error("Private provider diagnostic");
        } finally {
          finished();
        }
      })(),
    );
    const response = await app.inject("/events");
    expect(response.statusCode).toBe(200);
    expect(events(response.body)).toEqual([snapshot, failure]);
    expect(response.body).not.toContain("Private provider diagnostic");
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it("cancels the source and releases the handler when an HTTP client disconnects", async () => {
    const { app, open, closed } = await setup();
    const finished = vi.fn();
    open.mockImplementation(async (signal) => waitForCancellation(signal, finished));
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    const { request, frame } = await firstFrame(origin);
    try {
      expect(frame).toContain("fixture.snapshot");
      const signal = open.mock.calls[0]?.[0];
      expect(signal?.aborted).toBe(false);
      request.destroy();
      await vi.waitFor(() => expect(signal?.aborted).toBe(true));
      await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
      expect(finished).toHaveBeenCalledTimes(1);
    } finally {
      request.destroy();
    }
  });

  it("cancels the source and closes active HTTP streams during shutdown", async () => {
    const { app, open, closed } = await setup();
    const finished = vi.fn();
    open.mockImplementation(async (signal) => waitForCancellation(signal, finished));
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    const { request } = await firstFrame(origin);
    const closing = app.close();
    try {
      await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
      expect(open.mock.calls[0]?.[0].aborted).toBe(true);
      expect(finished).toHaveBeenCalledTimes(1);
    } finally {
      request.destroy();
      await closing;
    }
  });

  it("cancels an initial read when the HTTP client disconnects before SSE opens", async () => {
    const { app, open, closed } = await setup();
    let started = () => {};
    const reading = new Promise<void>((resolve) => {
      started = resolve;
    });
    open.mockImplementation(
      (signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          started();
        }),
    );
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    const request = get(`${origin}/events`);
    request.on("error", () => {});
    request.setTimeout(2000, () => request.destroy());
    try {
      await reading;
      request.destroy();
      await vi.waitFor(() => expect(open.mock.calls[0]?.[0].aborted).toBe(true));
      await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
    } finally {
      request.destroy();
    }
  });
});
