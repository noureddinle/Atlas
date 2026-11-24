import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const recoverRefundsJob = defineJob<JobPayload<typeof JOB_NAMES.recoverRefunds>>({
  name: JOB_NAMES.recoverRefunds,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverRefunds].parse(value),

  queue: {
    retryLimit: 2,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retryDelayMaxSeconds: 60,
    expireInSeconds: 60,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 3_600,
    deadLetter: true,
  },
});
