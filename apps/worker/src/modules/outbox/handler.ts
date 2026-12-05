import type { PublishOutboxPayload } from "@atlas/contract";
import {
  deliverWebhooksJob,
  type JobHandler,
  type JobQueue,
  publishOutboxJob,
  relayOutboxJob,
} from "@atlas/infra";
import type { OutboxService } from "./service.js";

export interface OutboxHandlerOptions {
  service: OutboxService;
  queue: Pick<JobQueue, "send">;
}

export interface OutboxHandlerOptions {
  service: OutboxService;
  queue: Pick<JobQueue, "send">;
  relay?: boolean;
}

export function createOutboxHandler({
  service,
  queue,
  relay = false,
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
      ...(relay && result.publishedCount > 0 ? [relayOutboxJob] : []),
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
