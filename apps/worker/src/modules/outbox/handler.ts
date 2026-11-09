import type { PublishOutboxPayload } from "@software/contract";
import {
  type JobHandler,
  type JobQueue,
  publishOutboxJob,
} from "@software/infra";
import type { OutboxService } from "./service.js";

export interface OutboxHandlerOptions {
  service: OutboxService;
  queue: Pick<JobQueue, "send">;
}

export function createOutboxHandler({
  service,
  queue,
}: OutboxHandlerOptions): JobHandler<PublishOutboxPayload> {
  return async (_payload, context) => {
    const result = await service.publishBatch(context.signal);

    if (result.publishedCount > 0) {
      context.logger.info(
        {
          publishedCount: result.publishedCount,
          deliveriesCreated: result.deliveriesCreated.toString(),
        },
        "Outbox batch published",
      );
    }

    if (!result.batchFull) return;

    context.signal.throwIfAborted();

    const jobId = await queue.send(publishOutboxJob, {
      version: 1,
    });

    if (jobId === null) {
      throw new Error("Failed to schedule the next outbox batch");
    }
  };
}