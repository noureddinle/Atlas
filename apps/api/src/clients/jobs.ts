import type { Config } from "@software/config";
import { JobQueue, type JobQueueOptions } from "@software/infra";

export function createApiQueueClient(
  config: Pick<Config, "DATABASE_URL" | "JOB_QUEUE_DATABASE_ROLE">,
  jobs: JobQueueOptions["jobs"],
): JobQueue {
  return new JobQueue({
    connectionString: config.DATABASE_URL,
    ...(config.JOB_QUEUE_DATABASE_ROLE !== undefined
      ? { databaseRole: config.JOB_QUEUE_DATABASE_ROLE }
      : {}),
    applicationName: "software-api",
    role: "producer",
    jobs,
  });
}