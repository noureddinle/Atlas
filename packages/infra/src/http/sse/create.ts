import { finished } from "node:stream/promises";
import { assertArgument, assertPositiveInteger, InfraError } from "../../shared/errors.js";
import { encodeSseMessage } from "./encode.js";
import {
  DEFAULT_SSE_MAX_DURATION_MS,
  type SseMessage,
  type SseStream,
  type SseStreamOptions,
} from "./types.js";
import { writeSseFrame } from "./write.js";

const HEARTBEAT = Buffer.from(": heartbeat\n\n", "utf8");

function timerValue(value: number, name: string): number {
  assertPositiveInteger(value, name);
  assertArgument(value <= 2_147_483_647, `${name} exceeds the timer limit`);
  return value;
}

export function createSseStream<T = unknown>(options: SseStreamOptions): SseStream<T> {
  const { response, signal: parentSignal } = options;
  const heartbeatMs = timerValue(options.heartbeatIntervalMs ?? 15_000, "heartbeatIntervalMs");
  const maxDurationMs = timerValue(
    options.maxDurationMs ?? DEFAULT_SSE_MAX_DURATION_MS,
    "maxDurationMs",
  );
  const writeTimeoutMs = timerValue(options.writeTimeoutMs ?? 10_000, "writeTimeoutMs");
  const maxFrameBytes = options.maxFrameBytes ?? 256 * 1024;

  assertPositiveInteger(maxFrameBytes, "maxFrameBytes");
  assertArgument(maxFrameBytes >= HEARTBEAT.length, "maxFrameBytes must accommodate a heartbeat");
  assertArgument(
    !response.headersSent && !response.destroyed && !response.writableEnded && response.writable,
    "SSE requires an unwritten, writable response",
  );
  parentSignal?.throwIfAborted();

  const controller = new AbortController();
  const { signal } = controller;

  let heartbeat: NodeJS.Timeout | undefined;
  let lifetime: NodeJS.Timeout | undefined;
  let flushDeadline: NodeJS.Timeout | undefined;
  let settled = false;
  let writing = false;
  let sending = false;
  let pending: Promise<void> = Promise.resolve();

  function stop(reason: unknown, force: boolean): void {
    if (settled) return;

    clearInterval(heartbeat);
    clearTimeout(lifetime);

    if (!signal.aborted) controller.abort(reason);

    if (force) {
      response.destroy();
      return;
    }

    if (response.destroyed) return;

    flushDeadline ??= setTimeout(() => response.destroy(), writeTimeoutMs);
    flushDeadline.unref();

    if (!response.writableEnded) response.end();
  }

  function onAbort(): void {
    stop(parentSignal?.reason, true);
  }

  function cleanup(): void {
    settled = true;
    clearInterval(heartbeat);
    clearTimeout(lifetime);
    clearTimeout(flushDeadline);
    parentSignal?.removeEventListener("abort", onAbort);

    if (!signal.aborted) {
      controller.abort(new InfraError("invalid_state", "SSE connection is closed"));
    }
  }

  void finished(response, { cleanup: true }).then(cleanup, cleanup);
  parentSignal?.addEventListener("abort", onAbort, { once: true });

  function write(frame: Buffer): Promise<void> {
    writing = true;

    const task = writeSseFrame(response, frame, signal, writeTimeoutMs)
      .catch((error: unknown) => {
        stop(error, true);
        throw error;
      })
      .finally(() => {
        writing = false;
      });

    pending = task;
    return task;
  }

  async function send(message: SseMessage<T>): Promise<void> {
    signal.throwIfAborted();
    assertArgument(!sending, "Await the previous SSE send before sending again");

    sending = true;

    try {
      const frame = encodeSseMessage(message, maxFrameBytes);

      await pending;
      signal.throwIfAborted();
      await write(frame);
    } finally {
      sending = false;
    }
  }

  try {
    response.statusCode = 200;
    response.removeHeader("Content-Length");
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-store, no-transform");
    response.setHeader("X-Accel-Buffering", "no");

    heartbeat = setInterval(() => {
      if (!signal.aborted && !writing && !sending) {
        void write(HEARTBEAT).catch(() => undefined);
      }
    }, heartbeatMs);
    heartbeat.unref();

    lifetime = setTimeout(() => {
      stop(new InfraError("timeout", "SSE connection lifetime expired"), true);
    }, maxDurationMs);
    lifetime.unref();

    response.flushHeaders();
  } catch (error) {
    stop(error, true);
    throw error;
  }

  return {
    signal,
    send,
    close() {
      stop(new InfraError("shutdown_in_progress", "SSE stream ended"), false);
    },
  };
}
