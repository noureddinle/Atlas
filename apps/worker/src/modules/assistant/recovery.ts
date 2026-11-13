import type { RecoverAssistantJobsPayload } from "@software/contract";
import type { DatabaseClient } from "@software/db";
import {
  expireAssistantJobs,
  listRecoverableAssistantJobs,
  pruneAssistantJobs,
} from "@software/db";
import type { JobHandler, JobQueue } from "@software/infra";
import { processAssistantJob } from "@software/infra";

export function createAssistantRecoveryHandler({
  db,
  queue,
}: {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}): JobHandler<RecoverAssistantJobsPayload> {
  return async (_payload, context) => {
    context.signal.throwIfAborted();
    await expireAssistantJobs(db);
    context.signal.throwIfAborted();
    await pruneAssistantJobs(db);
    context.signal.throwIfAborted();
    const jobs = await listRecoverableAssistantJobs(db);
    for (const job of jobs) {
      context.signal.throwIfAborted();
      // A null ID here means the same recovery wakeup is already queued.
      await queue.send(
        processAssistantJob,
        {
          version: 1,
          merchantId: job.merchant_id,
          mode: job.mode,
          assistantJobId: job.id,
        },
        { singletonKey: job.id },
      );
    }
  };
}
