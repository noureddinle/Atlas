import type { RecoverChatRunsPayload } from "@software/contract";
import type { DatabaseClient } from "@software/db";
import { expireChatRuns, listRecoverableChatRuns, pruneChatRuns } from "@software/db";
import type { JobHandler, JobQueue } from "@software/infra";
import { processChatRunJob } from "@software/infra";

export function createChatRecoveryHandler({
  db,
  queue,
}: {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}): JobHandler<RecoverChatRunsPayload> {
  return async (_payload, context) => {
    context.signal.throwIfAborted();
    await expireChatRuns(db);
    context.signal.throwIfAborted();
    await pruneChatRuns(db);
    context.signal.throwIfAborted();
    const runs = await listRecoverableChatRuns(db);
    for (const run of runs) {
      context.signal.throwIfAborted();
      // A null ID here means the same recovery wakeup is already queued.
      await queue.send(
        processChatRunJob,
        {
          version: 1,
          merchantId: run.merchant_id,
          mode: run.mode,
          chatRunId: run.id,
        },
        { singletonKey: run.id },
      );
    }
  };
}
