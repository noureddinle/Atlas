import { getEventListeners } from "node:events";
import type { ServerResponse } from "node:http";
import { Writable } from "node:stream";
import { finished } from "node:stream/promises";
import { setImmediate as tick } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSseStream } from "../../../src/http/sse/create.js";
import { writeSseFrame } from "../../../src/http/sse/write.js";

// A native Writable supplies real drain/finish/error semantics without a socket.
class Response extends Writable {
  headersSent = false;
  statusCode = 0;
  hold = false;
  readonly chunks: Buffer[] = [];
  readonly headers = new Map<string, string>();
  readonly callbacks: Array<(error?: Error | null) => void> = [];

  constructor(highWaterMark = 16_384) {
    super({ highWaterMark });
    responses.push(this);
  }

  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    this.chunks.push(Buffer.from(chunk));
    if (this.hold) this.callbacks.push(callback);
    else callback();
  }

  setHeader(name: string, value: string) {
    this.headers.set(name.toLowerCase(), value);
  }
  removeHeader(name: string) {
    this.headers.delete(name.toLowerCase());
  }
  flushHeaders() {
    this.headersSent = true;
  }
  release() {
    this.callbacks.shift()?.();
  }
  raw() {
    return this as unknown as ServerResponse;
  }
}

const responses: Response[] = [];
afterEach(async () => {
  for (const response of responses.splice(0)) {
    response.destroy();
    while (response.callbacks.length) response.release();
  }
  await tick();
  vi.useRealTimers();
});

function expectClean(response: Response, signal?: AbortSignal) {
  for (const event of ["drain", "finish", "close", "error"]) {
    expect(response.listenerCount(event), event).toBe(0);
  }
  if (signal) expect(getEventListeners(signal, "abort")).toHaveLength(0);
}

describe("bounded SSE writes", () => {
  it("waits for existing backpressure before accepting another frame", async () => {
    const response = new Response(1);
    response.hold = true;
    response.write(Buffer.from("first"));
    const pending = writeSseFrame(
      response.raw(),
      Buffer.from("second"),
      new AbortController().signal,
      500,
    );
    expect(response.chunks.map(String)).toEqual(["first"]);
    response.release();
    await tick();
    expect(response.chunks.map(String)).toEqual(["first", "second"]);
    response.release();
    await pending;
    expect(response.listenerCount("drain")).toBe(0);
    expect(response.listenerCount("close")).toBe(0);
  });

  it("times out stalled writes and removes its wait listeners", async () => {
    const response = new Response(1);
    response.hold = true;
    await expect(
      writeSseFrame(response.raw(), Buffer.from("held"), new AbortController().signal, 10),
    ).rejects.toMatchObject({ code: "timeout" });
    expectClean(response);
  });

  it("preserves cancellation and releases drain listeners", async () => {
    const response = new Response(1);
    response.hold = true;
    const controller = new AbortController();
    const reason = new Error("synthetic cancellation");
    const pending = writeSseFrame(response.raw(), Buffer.from("held"), controller.signal, 500);
    const rejected = expect(pending).rejects.toBe(reason);
    controller.abort(reason);
    await rejected;
    expectClean(response, controller.signal);
  });

  it("rejects a disconnected client without waiting for the deadline", async () => {
    const response = new Response(1);
    response.hold = true;
    const pending = writeSseFrame(
      response.raw(),
      Buffer.from("held"),
      new AbortController().signal,
      500,
    );
    const rejected = expect(pending).rejects.toMatchObject({ code: "invalid_state" });
    response.destroy();
    await rejected;
    expectClean(response);
  });
});

describe("SSE stream lifecycle", () => {
  it("preserves existing headers and flushes the final event before closing", async () => {
    const response = new Response();
    response.headers.set("access-control-allow-origin", "https://web.example.invalid");
    response.headers.set("content-length", "999");
    const controller = new AbortController();
    const stream = createSseStream({ response: response.raw(), signal: controller.signal });
    await stream.send({ event: "result", data: { text: "سلام" } });
    stream.close();
    stream.close();
    await finished(response, { cleanup: true });
    await tick();
    expect(response.statusCode).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store, no-transform");
    expect(response.headers.get("access-control-allow-origin")).toBe("https://web.example.invalid");
    expect(response.headers.has("content-length")).toBe(false);
    expect(Buffer.concat(response.chunks).toString()).toContain('data: {"text":"سلام"}\n\n');
    expect(stream.signal.aborted).toBe(true);
    expectClean(response, controller.signal);
  });

  it("emits heartbeats, enforces connection lifetime and clears all timers", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const response = new Response();
    const controller = new AbortController();
    const stream = createSseStream({
      response: response.raw(),
      signal: controller.signal,
      heartbeatIntervalMs: 10,
      maxDurationMs: 30,
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(Buffer.concat(response.chunks).toString()).toBe(": heartbeat\n\n");
    await vi.advanceTimersByTimeAsync(20);
    await tick();
    expect(response.destroyed).toBe(true);
    expect(stream.signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expectClean(response, controller.signal);
  });

  it("serializes an application event behind a backpressured heartbeat", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const response = new Response(1);
    response.hold = true;
    const stream = createSseStream({ response: response.raw(), heartbeatIntervalMs: 10 });
    await vi.advanceTimersByTimeAsync(10);
    const pending = stream.send({ event: "result", data: { ok: true } });
    await vi.advanceTimersByTimeAsync(20);
    expect(response.chunks).toHaveLength(1);
    response.release();
    await tick();
    expect(response.chunks).toHaveLength(2);
    expect(response.chunks[1]?.toString()).toContain("event: result");
    await expect(stream.send({ data: "concurrent" })).rejects.toMatchObject({
      code: "invalid_argument",
    });
    response.release();
    await pending;
    stream.close();
    await finished(response, { cleanup: true });
    await tick();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts a buffered send when the parent is cancelled", async () => {
    const response = new Response(1);
    response.hold = true;
    const controller = new AbortController();
    const stream = createSseStream({ response: response.raw(), signal: controller.signal });
    const pending = stream.send({ data: "held" });
    await tick();
    const reason = new Error("shutdown");
    const rejected = expect(pending).rejects.toBe(reason);
    controller.abort(reason);
    await rejected;
    await tick();
    expect(response.destroyed).toBe(true);
    expectClean(response, controller.signal);
  });

  it("bounds graceful shutdown when accepted output never flushes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const response = new Response();
    response.hold = true;
    const stream = createSseStream({ response: response.raw(), writeTimeoutMs: 20 });
    await stream.send({ data: "accepted but held" });
    stream.close();
    expect(response.destroyed).toBe(false);
    await vi.advanceTimersByTimeAsync(20);
    await tick();
    expect(response.destroyed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expectClean(response);
  });
});
