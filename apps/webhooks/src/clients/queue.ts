import type { WebhooksConfig } from "@atlas/config";
import { JobQueue, type JobQueueOptions, type Logger } from "@atlas/infra";

export function createWebhooksJobQueue(
  config: Pick<WebhooksConfig, "DATABASE_URL" | "JOB_QUEUE_DATABASE_ROLE">,
  jobs: JobQueueOptions["jobs"],
  logger: Logger,
): JobQueue {
  return new JobQueue({
    connectionString: config.DATABASE_URL,
    ...(config.JOB_QUEUE_DATABASE_ROLE !== undefined
      ? { databaseRole: config.JOB_QUEUE_DATABASE_ROLE }
      : {}),
    applicationName: "atlas-webhooks",
    role: "worker",
    jobs,
    logger,
  });
}
