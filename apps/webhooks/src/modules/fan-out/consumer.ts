import { type MerchantEvent, parseEventBusMessage } from "@atlas/contract";
import {
  childLogger,
  type EventQueue,
  errorFields,
  type Logger,
  PollingWorker,
  type ReceivedEventMessage,
} from "@atlas/infra";
import type { EventFanOutService, FanOutOutcome } from "./service.js";

export interface EventConsumerOptions {
  queue: Pick<EventQueue, "visibilityTimeoutSeconds" | "receive" | "delete" | "extendVisibility">;
  service: Pick<EventFanOutService, "fanOut">;
  logger: Logger;
  /**
   * Messages received and fanned out together. Each holds a database connection while it
   * commits, so this stays below the pool's ten connections. @default 5
   */
  batchSize?: number;
}

type ConsumeResult = "acknowledged" | "rejected" | "failed";

/**
 * Fans out the events the queue delivers. A message is deleted only after its fan-out
 * transaction has committed as published or already_published, including an event no endpoint
 * subscribes to. Any other message stays in the queue: SQS delivers it again after its visibility
 * timeout and, after the queue's maximum receives, moves it to the dead-letter queue. Duplicates
 * are harmless because fan-out locks the event and skips one that is already published. The
 * outbox sweeper still fans out an event whose message never arrives.
 */
export function createEventConsumer({
  queue,
  service,
  logger,
  batchSize = 5,
}: EventConsumerOptions) {
  let visibilitySeconds: number | undefined;

  async function consume(
    message: ReceivedEventMessage,
    visibility: number,
  ): Promise<ConsumeResult> {
    const log = childLogger(logger, {
      messageId: message.messageId,
      receiveCount: message.receiveCount,
    });
    let event: MerchantEvent;

    try {
      event = parseEventBusMessage(message);
    } catch {
      // Retrying cannot fix it: it reaches the dead-letter queue for inspection.
      log.warn({}, "Rejected a malformed event bus message");
      return "rejected";
    }

    // Do not overlap renewals or leave one running after we release this receipt.
    const renewal = new AbortController();
    let pending: Promise<void> | undefined;
    const heartbeat = setInterval(() => {
      if (pending) return;
      pending = queue
        .extendVisibility(message.receiptHandle, visibility, renewal.signal)
        .catch((error: unknown) => {
          if (!renewal.signal.aborted) {
            log.warn(
              { eventId: event.id, ...errorFields(error) },
              "Event visibility renewal failed",
            );
          }
        })
        .finally(() => {
          pending = undefined;
        });
    }, visibility * 500);
    let outcome: FanOutOutcome;

    try {
      outcome = await service.fanOut(event);
    } catch (error) {
      log.error({ eventId: event.id, ...errorFields(error) }, "Event fan-out failed");
      return "failed";
    } finally {
      clearInterval(heartbeat);
      if (pending) {
        renewal.abort();
        await pending;
      }
    }

    if (outcome.status === "unknown_event") {
      // Not in this database's outbox, e.g. another environment's topic.
      log.warn({ eventId: event.id }, "Rejected an event bus message for an unknown event");
      return "rejected";
    }

    if (outcome.status === "published") {
      log.info(
        { eventId: event.id, deliveriesCreated: outcome.deliveriesCreated.toString() },
        "Event fanned out",
      );
    }

    try {
      await queue.delete(message.receiptHandle);
    } catch (error) {
      // Safe: the redelivered message finds the event already published.
      log.warn({ eventId: event.id, ...errorFields(error) }, "Event message was not deleted");
      return "failed";
    }

    return "acknowledged";
  }

  const worker = new PollingWorker({
    name: "event-consumer",
    batchSize,
    // The long poll does the waiting.
    idleDelayMs: 100,
    maxIdleDelayMs: 1_000,
    logger,
    async tick({ signal, limit }) {
      visibilitySeconds ??= await queue.visibilityTimeoutSeconds(signal);
      signal.throwIfAborted();
      const visibility = visibilitySeconds;
      const messages = await queue.receive({ maxMessages: limit, signal });
      const results = await Promise.all(messages.map((message) => consume(message, visibility)));
      const failed = results.filter((result) => result === "failed").length;

      // Back off during a database outage or repeated queue failures.
      if (failed > 0) throw new Error(`${failed} of ${messages.length} events failed to process`);

      return messages.length;
    },
  });

  return {
    /** Starts long polling in the background. */
    start: () => worker.start(),
    /** Ends the current long poll and waits for the messages in hand to settle. */
    stop: () => worker.stop(),
  };
}
