import type { RelayOutboxPayload } from "@atlas/contract";
import { type JobHandler, type JobQueue, relayOutboxJob } from "@atlas/infra";
import type { OutboxRelayProcessor } from "./processing.js";

export interface OutboxRelayHandlerOptions {
  relay: Pick<OutboxRelayProcessor, "relayBatch">;
  queue: Pick<JobQueue, "send">;
}

export function createOutboxRelayHandler({
  relay,
  queue,
}: OutboxRelayHandlerOptions): JobHandler<RelayOutboxPayload> {
  return async (_payload, context) => {
    const result = await relay.relayBatch(context.signal);

    if (result.invalidEvents.length > 0) {
      context.logger.error(
        { events: result.invalidEvents },
        "Outbox events failed public validation and were left unrelayed",
      );
    }

    if (result.relayed > 0) {
      context.logger.info({ relayed: result.relayed }, "Outbox batch relayed");
    }

    // More may be waiting. Without progress, leave it to the next wake or the
    // minute schedule instead of spinning on events that cannot be relayed.
    if (!result.batchFull || result.relayed === 0) return;

    context.signal.throwIfAborted();

    if ((await queue.send(relayOutboxJob, { version: 1 })) === null) {
      throw new Error(`Failed to schedule ${relayOutboxJob.name}`);
    }
  };
}
