import type { PublishOutboxPayload } from "@software/contract";
import {
  deliverWebhooksJob,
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

    const wakeups = [
      ...(result.deliveriesCreated > 0n ? [deliverWebhooksJob] : []),
      ...(result.batchFull ? [publishOutboxJob] : []),
    ];

    for (const job of wakeups) {
      context.signal.throwIfAborted();

      const jobId = await queue.send(job, { version: 1 });

      if (jobId === null) {
        throw new Error(`Failed to schedule ${job.name}`);
      }
    }
  };
}
