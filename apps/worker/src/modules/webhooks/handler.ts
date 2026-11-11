import type { DeliverWebhooksPayload } from "@software/contract";
import { deliverWebhooksJob, type JobHandler, type JobQueue } from "@software/infra";
import type { WebhookDeliveryService } from "./service.js";

const PARALLEL_DELIVERIES = 4;
const MAX_ROUNDS = 5;
const RUN_BUDGET_MS = 20_000;

export interface WebhookDeliveryHandlerOptions {
  service: WebhookDeliveryService;
  queue: Pick<JobQueue, "send">;
}

export function createWebhookDeliveryHandler({
  service,
  queue,
}: WebhookDeliveryHandlerOptions): JobHandler<DeliverWebhooksPayload> {
  return async (_payload, context) => {
    const stopAt = performance.now() + RUN_BUDGET_MS;
    const counts = { succeeded: 0, failed: 0, stale: 0 };
    let drained = false;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      context.signal.throwIfAborted();

      const results = await Promise.allSettled(
        Array.from({ length: PARALLEL_DELIVERIES }, () => service.deliverNext(context.signal)),
      );

      let firstFailure: PromiseRejectedResult | undefined;
      let hasWork = false;

      for (const result of results) {
        if (result.status === "rejected") {
          firstFailure ??= result;
          continue;
        }

        if (result.value !== "idle") {
          hasWork = true;
          counts[result.value] += 1;
        }
      }

      if (firstFailure) throw firstFailure.reason;

      if (!hasWork) {
        drained = true;
        break;
      }

      if (performance.now() >= stopAt) break;
    }

    if (counts.succeeded + counts.failed + counts.stale > 0) {
      context.logger.info(counts, "Webhook delivery batch processed");
    }

    if (drained) return;

    context.signal.throwIfAborted();

    const jobId = await queue.send(deliverWebhooksJob, {
      version: 1,
    });

    if (jobId === null) {
      throw new Error("Failed to schedule the next webhook delivery batch");
    }
  };
}
