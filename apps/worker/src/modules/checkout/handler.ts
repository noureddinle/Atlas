import type { ExpireCheckoutSessionsPayload } from "@software/contract";
import {
  expireCheckoutSessionsJob,
  type JobHandler,
  type JobQueue,
  publishOutboxJob,
} from "@software/infra";
import type { CheckoutExpiryService } from "./service.js";

export interface CheckoutExpiryHandlerOptions {
  service: CheckoutExpiryService;
  queue: Pick<JobQueue, "send">;
}

export function createCheckoutExpiryHandler({
  service,
  queue,
}: CheckoutExpiryHandlerOptions): JobHandler<ExpireCheckoutSessionsPayload> {
  return async (_payload, context) => {
    context.signal.throwIfAborted();

    const result = await service.expireBatch(context.signal);

    context.signal.throwIfAborted();

    if (result.expiredCount > 0) {
      context.logger.info({ expiredCount: result.expiredCount }, "Checkout expiry batch processed");
    }

    const wakeups = [
      ...(result.expiredCount > 0 ? [publishOutboxJob] : []),
      ...(result.batchFull ? [expireCheckoutSessionsJob] : []),
    ];

    for (const job of wakeups) {
      context.signal.throwIfAborted();

      const jobId = await queue.send(job, { version: 1 });

      if (jobId === null) {
        throw new Error("Failed to schedule " + job.name);
      }
    }
  };
}