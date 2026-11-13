import type { Config } from "@software/config";
import {
  emailJob,
  JobQueue,
  processAssistantJob,
  processBankVerificationJob,
  processPaymentCallbacksJob,
  processPaymentJob,
  processPayoutJob,
  processRefundJob,
  publishOutboxJob,
} from "@software/infra";

export function createApiJobQueue(config: Pick<Config, "DATABASE_URL">): JobQueue {
  return new JobQueue({
    connectionString: config.DATABASE_URL,
    applicationName: "software-api",
    role: "producer",
    jobs: [
      emailJob,
      processAssistantJob,
      processPaymentCallbacksJob,
      processPaymentJob,
      processPayoutJob,
      processRefundJob,
      processBankVerificationJob,
      publishOutboxJob,
    ],
  });
}
