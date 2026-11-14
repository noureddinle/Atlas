import { createSseStream, type SseStream } from "@software/infra";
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
  const controller = new AbortController();
  const signal = options.shutdownSignal
    ? AbortSignal.any([controller.signal, options.shutdownSignal])
    : controller.signal;

  function onClose() {
    if (!reply.raw.writableFinished) controller.abort();
  }

  function onAbort() {
    if (!reply.raw.writableFinished) reply.raw.destroy();
  }

  reply.raw.once("close", onClose);
  signal.addEventListener("abort", onAbort, { once: true });

  if (reply.raw.destroyed) controller.abort();
  if (signal.aborted) onAbort();

  try {
    signal.throwIfAborted();

    const events = await options.open(signal);

    signal.throwIfAborted();

    for (const [name, value] of Object.entries(reply.getHeaders())) {
      if (value !== undefined) reply.raw.setHeader(name, value);
    }

    reply.hijack();

    let stream: SseStream<T> | undefined;

    try {
      stream = createSseStream<T>({
        response: reply.raw,
        signal,
      });

      for await (const event of events) {
        if (stream.signal.aborted) break;

        await stream.send({
          event: event.type,
          data: event,
        });
      }
    } catch {
      const active = !signal.aborted && !reply.raw.destroyed && !stream?.signal.aborted;

      if (active) {
        request.log.warn("SSE stream ended unexpectedly");
      }

      if (!stream) {
        reply.raw.destroy();
        return;
      }

      if (active) {
        await stream
          .send({
            event: options.failure.type,
            data: options.failure,
          })
          .catch(() => undefined);
      }
    } finally {
      stream?.close();
    }
  } finally {
    reply.raw.off("close", onClose);
    signal.removeEventListener("abort", onAbort);
  }
}
