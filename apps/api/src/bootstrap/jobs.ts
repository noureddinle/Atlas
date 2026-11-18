import type { Config } from "@software/config";
import {
  emailJob,
  type JobQueue,
  processAccountVerificationJob,
  processChatRunJob,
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
    processChatRunJob,
    processPaymentCallbacksJob,
    processPaymentJob,
    processPayoutJob,
    processRefundJob,
    processAccountVerificationJob,
    processVerificationCaseJob,
    publishOutboxJob,
  ]);
}
