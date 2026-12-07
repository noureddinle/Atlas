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
  return async (payload, context) => {
    const result = await relay.relayBatch(context.signal, payload.afterEventId);

    if (result.invalidEvents.length > 0) {
      context.logger.error(
        { events: result.invalidEvents },
        "Outbox events failed public validation and were left unrelayed",
      );
    }

    if (result.relayed > 0) {
      context.logger.info({ relayed: result.relayed }, "Outbox batch relayed");
    }

    const afterEventId = result.nextAfterEventId;
    if (afterEventId === undefined) return;

    context.signal.throwIfAborted();

    const jobId = await queue.send(relayOutboxJob, {
      version: 1,
      afterEventId,
    });
    
    if (jobId === null) {
      throw new Error(`Failed to schedule ${relayOutboxJob.name}`);
    }
  };
}
