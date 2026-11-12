import { createSubscriptionsProcessor } from "./processing.js";
import type { SubscriptionsServiceOptions } from "./types.js";
import {
  createSubscriptionsWorkflow,
  type SubscriptionWorkflowResult,
} from "./workflow.js";

export type { SubscriptionsServiceOptions } from "./types.js";

const RUN_BUDGET_MS = 20_000;

type SubscriptionFailure = Extract<
  SubscriptionWorkflowResult,
  { errorCode: string }
>;

export function createSubscriptionsService(options: SubscriptionsServiceOptions) {
  const { db, batchSize = 25 } = options;

  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new RangeError("Subscription batch size must be between 1 and 100");
  }

  const workflow = createSubscriptionsWorkflow({
    db,
    processor: createSubscriptionsProcessor(options),
  });

  async function processBatch(signal?: AbortSignal) {
    signal?.throwIfAborted();

    const stopAt = performance.now() + RUN_BUDGET_MS;

    const counts = {
      processed: 0,
      retry_scheduled: 0,
      stale: 0,
      invoicesCreated: 0,
      invoicesIssued: 0,
      periodsAdvanced: 0,
    };

    const outcomes = {
      idle: 0,
      waiting: 0,
      void: 0,
      scheduled: 0,
      canceled: 0,
    };

    const failures: SubscriptionFailure[] = [];

    let handled = 0;
    let drained = false;

    for (let index = 0; index < batchSize; index++) {
      signal?.throwIfAborted();

      const result = await workflow.processNext(signal);

      signal?.throwIfAborted();

      if (result.status === "idle") {
        drained = true;
        break;
      }

      handled++;
      counts[result.status]++;

      if (result.status === "processed") {
        outcomes[result.result.outcome]++;
        counts.invoicesCreated += result.result.invoicesCreated;
        counts.invoicesIssued += result.result.invoicesIssued;
        counts.periodsAdvanced += result.result.periodsAdvanced;
      } else {
        failures.push(result);
      }

      if (performance.now() >= stopAt) break;
    }

    return { handled, drained, counts, outcomes, failures };
  }

  return { processBatch };
}

export type SubscriptionsService = ReturnType<typeof createSubscriptionsService>;