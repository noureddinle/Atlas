import type { PublishOutboxPayload } from "@atlas/contract";
import { type JobHandler, type JobQueue, publishOutboxJob } from "@atlas/infra";
import type { OutboxSweeper } from "./sweeper.js";

export interface OutboxSweepHandlerOptions {
  sweeper: Pick<OutboxSweeper, "sweepBatch">;
  queue: Pick<JobQueue, "send">;
}

export function createOutboxSweepHandler({
  sweeper,
  queue,
}: OutboxSweepHandlerOptions): JobHandler<PublishOutboxPayload> {
  return async (_payload, context) => {
    const result = await sweeper.sweepBatch(context.signal);

    if (result.publishedCount > 0) {
      context.logger.warn(
        {
          publishedCount: result.publishedCount,
          deliveriesCreated: result.deliveriesCreated.toString(),
        },
        "Swept events the event bus did not deliver",
      );
    }

    if (!result.batchFull) return;

    context.signal.throwIfAborted();

    if ((await queue.send(publishOutboxJob, { version: 1 })) === null) {
      throw new Error(`Failed to schedule ${publishOutboxJob.name}`);
    }
  };
}
