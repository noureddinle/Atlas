import { finished } from "node:stream/promises";
import { type ConcurrencyLease, createSseStream, errorFields, type SseStream } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { FastifyReply, FastifyRequest } from "fastify";

export interface SseResponseOptions<T extends { type: string }> {
  open(signal: AbortSignal): Promise<AsyncIterable<T>>;
  failure: T;
  shutdownSignal?: AbortSignal | undefined;
}

export async function sendSseEvents<T extends { type: string }>(
  request: FastifyRequest,
  reply: FastifyReply,
  options: SseResponseOptions<T>,
): Promise<void> {
  const admission = request.server.sse;
  if (!admission) throw new AppError("service_unavailable", "Stream admission is unavailable.");
  const controller = new AbortController();
  const signal = AbortSignal.any([
    controller.signal,
    admission.signal,
    ...(options.shutdownSignal ? [options.shutdownSignal] : []),
  ]);
  let lease: ConcurrencyLease | undefined;
  let releasing: Promise<void> | undefined;
  let stream: SseStream<T> | undefined;

  function release(): Promise<void> {
    if (!lease) return Promise.resolve();
    releasing ??= lease.release().catch((error: unknown) => {
      request.log.warn(errorFields(error), "SSE capacity release failed; the lease will expire");
    });
    return releasing;
  }

  function onClose() {
    controller.abort();
    void release();
  }

  function onAbort() {
    if (!reply.raw.writableFinished) reply.raw.destroy();
    void release();
  }

  reply.raw.once("close", onClose);
  signal.addEventListener("abort", onAbort, { once: true });
  const deadline = setTimeout(
    () => controller.abort(new Error("SSE connection deadline exceeded")),
    admission.maxDurationMs,
  );
  deadline.unref();
  if (reply.raw.destroyed) controller.abort();
  if (signal.aborted) onAbort();

  try {
    signal.throwIfAborted();
    lease = await admission.acquire(request, reply);
    signal.throwIfAborted();
    const events = await options.open(signal);
    signal.throwIfAborted();

    for (const [name, value] of Object.entries(reply.getHeaders())) {
      if (value !== undefined) reply.raw.setHeader(name, value);
    }
    reply.hijack();
    try {
      stream = createSseStream<T>({
        response: reply.raw,
        signal,
        maxDurationMs: admission.maxDurationMs,
      });
      for await (const event of events) {
        if (stream.signal.aborted) break;
        await stream.send({ event: event.type, data: event });
      }
    } catch {
      const active = !signal.aborted && !reply.raw.destroyed && !stream?.signal.aborted;
      if (active) request.log.warn("SSE stream ended unexpectedly");
      if (!stream) {
        reply.raw.destroy();
        return;
      }
      if (active) {
        await stream
          .send({ event: options.failure.type, data: options.failure })
          .catch(() => undefined);
      }
    } finally {
      stream?.close();
      if (stream) await finished(reply.raw, { cleanup: true }).catch(() => undefined);
    }
  } finally {
    clearTimeout(deadline);
    reply.raw.off("close", onClose);
    signal.removeEventListener("abort", onAbort);
    // Preserve JSON error replies before SSE starts, and let completed frames flush.
    if (!stream) controller.abort();
    await release();
  }
}
