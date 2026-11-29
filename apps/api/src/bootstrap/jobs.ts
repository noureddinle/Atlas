import type { Config } from "@atlas/config";
import {
  deleteStorageObjectJob,
  emailJob,
  type JobQueue,
  processAccountApplicationJob,
  processAccountVerificationJob,
  processChatRunJob,
  processPaymentCallbacksJob,
  processPaymentJob,
  processPayoutJob,
  processPotClosureJob,
  processPotOpeningJob,
  processPotTransferJob,
  processRefundJob,
  processVerificationCaseJob,
  publishOutboxJob,
} from "@atlas/infra";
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
    deleteStorageObjectJob,
    processPotOpeningJob,
    processPotTransferJob,
    processPotClosureJob,
    processAccountApplicationJob,
  ]);
}
