import type { Config } from "@software/config";
import {
  emailJob,
  type JobQueue,
  processAccountVerificationJob,
  processAssistantJob,
  processPaymentCallbacksJob,
  processPaymentJob,
  processPayoutJob,
  processRefundJob,
  processVerificationCaseJob,
  publishOutboxJob,
} from "@software/infra";
import { createApiQueueClient } from "../clients/index.js";

export function createApiJobQueue(
  config: Pick<Config, "DATABASE_URL" | "JOB_QUEUE_DATABASE_ROLE">,
): JobQueue {
  return createApiQueueClient(config, [
    emailJob,
    processAssistantJob,
    processPaymentCallbacksJob,
    processPaymentJob,
    processPayoutJob,
    processRefundJob,
    processAccountVerificationJob,
    processVerificationCaseJob,
    publishOutboxJob,
  ]);
}
