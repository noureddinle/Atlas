import type { Config } from "@software/config";
import { JobQueue, type JobQueueOptions } from "@software/infra";

export function createApiQueueClient(
  config: Pick<Config, "DATABASE_URL">,
  jobs: JobQueueOptions["jobs"],
): JobQueue {
  return new JobQueue({
    connectionString: config.DATABASE_URL,
    applicationName: "software-api",
    role: "producer",
    jobs,
  });
}
