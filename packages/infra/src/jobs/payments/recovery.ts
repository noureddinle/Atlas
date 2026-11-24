import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const recoverPaymentsJob = defineJob<JobPayload<typeof JOB_NAMES.recoverPayments>>({
  name: JOB_NAMES.recoverPayments,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverPayments].parse(value),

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
