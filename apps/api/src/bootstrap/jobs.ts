import type { Config } from "@atlas/config";
import {
  deleteStorageObjectJob,
  emailJob,
  indexDocumentJob,
  type JobDefinition,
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
  relayOutboxJob,
  type SendJobOptions,
} from "@atlas/infra";
import { AppError } from "@atlas/shared";
import { createApiQueueClient } from "../clients/index.js";

/**
 * Enqueues a job in the caller's transaction so it commits with the business write.
 * A dropped send aborts that transaction as `service_unavailable`.
 */
export async function sendInTransaction<T extends object>(
  queue: Pick<JobQueue, "send">,
  trx: NonNullable<SendJobOptions["transaction"]>,
  job: JobDefinition<T>,
  payload: T,
  unavailableMessage: string,
): Promise<void> {
  const id = await queue.send(job, payload, { transaction: trx });
  if (id === null) throw new AppError("service_unavailable", unavailableMessage);
}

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
    relayOutboxJob,
    deleteStorageObjectJob,
    processPotOpeningJob,
    processPotTransferJob,
    processPotClosureJob,
    processAccountApplicationJob,
    indexDocumentJob,
  ]);
}
