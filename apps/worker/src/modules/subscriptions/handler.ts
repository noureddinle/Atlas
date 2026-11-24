import type { ProcessSubscriptionsPayload } from "@atlas/contract";
import {
  type JobHandler,
  type JobQueue,
  processSubscriptionsJob,
  publishOutboxJob,
} from "@atlas/infra";
import type { SubscriptionsService } from "./service.js";

export interface SubscriptionsHandlerOptions {
  service: SubscriptionsService;
  queue: Pick<JobQueue, "send">;
}

export function createSubscriptionsHandler({
  service,
  queue,
}: SubscriptionsHandlerOptions): JobHandler<ProcessSubscriptionsPayload> {
  return async (_payload, context) => {
    context.signal.throwIfAborted();

    const result = await service.processBatch(context.signal);

    context.signal.throwIfAborted();

    // Also wake publication after an idle retry of a batch that already committed.
    const publicationId = await queue.send(publishOutboxJob, { version: 1 });
    if (publicationId === null) {
      throw new Error("Could not wake subscription event publication.");
    }

    for (const failure of result.failures) {
      context.signal.throwIfAborted();

      const fields = {
        merchantId: failure.target.merchant_id,
        subscriptionId: failure.target.subscription_id,
        errorCode: failure.errorCode,
      };

      if (failure.status === "retry_scheduled") {
        context.logger.warn(fields, "Subscription retry scheduled");
      } else {
        context.logger.debug(fields, "Subscription changed before retry scheduling");
      }
    }

    if (result.handled > 0) {
      context.logger.info(
        {
          handled: result.handled,
          ...result.counts,
          outcomes: result.outcomes,
        },
        "Subscription batch processed",
      );
    }

    if (!result.drained) {
      context.signal.throwIfAborted();

      const jobId = await queue.send(processSubscriptionsJob, { version: 1 });

      if (jobId === null) {
        throw new Error(`Failed to schedule ${processSubscriptionsJob.name}`);
      }
    }

    context.signal.throwIfAborted();
  };
}
