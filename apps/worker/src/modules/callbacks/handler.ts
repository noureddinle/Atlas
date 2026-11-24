import type { ProcessPaymentCallbacksPayload } from "@atlas/contract";
import {
  type JobHandler,
  type JobQueue,
  processPaymentCallbacksJob,
  publishOutboxJob,
} from "@atlas/infra";
import type { PaymentCallbacksService } from "./service.js";

const MAX_CALLBACKS = 50;
const RUN_BUDGET_MS = 20_000;

export interface PaymentCallbacksHandlerOptions {
  service: PaymentCallbacksService;
  queue: Pick<JobQueue, "send">;
}

export function createPaymentCallbacksHandler({
  service,
  queue,
}: PaymentCallbacksHandlerOptions): JobHandler<ProcessPaymentCallbacksPayload> {
  return async (_payload, context) => {
    const stopAt = performance.now() + RUN_BUDGET_MS;

    const counts = {
      processed: 0,
      rejected: 0,
      retry_scheduled: 0,
      dead_lettered: 0,
      stale: 0,
    };

    let eventsCreated = 0;
    let handled = 0;
    let drained = false;

    for (let index = 0; index < MAX_CALLBACKS; index++) {
      context.signal.throwIfAborted();

      const result = await service.processNext(context.signal);

      if (result.status === "idle") {
        drained = true;
        break;
      }

      counts[result.status]++;
      handled++;
      eventsCreated += result.eventsCreated;

      if (performance.now() >= stopAt) break;
    }

    if (handled > 0) {
      context.logger.info({ ...counts, eventsCreated }, "Payment callback batch processed");
    }

    const wakeups = [
      // An idle retry may follow a committed batch whose publication wakeup failed.
      publishOutboxJob,
      ...(!drained ? [processPaymentCallbacksJob] : []),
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
