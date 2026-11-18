import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const recoverChatRunsJob = defineJob<JobPayload<typeof JOB_NAMES.recoverChatRuns>>({
  name: JOB_NAMES.recoverChatRuns,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverChatRuns].parse(value),
  queue: {
    retryLimit: 2,
    retryDelaySeconds: 10,
    expireInSeconds: 60,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 3_600,
  },
});
