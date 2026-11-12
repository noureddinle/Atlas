import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const expireCheckoutSessionsJob = defineJob<
  JobPayload<typeof JOB_NAMES.expireCheckoutSessions>
>({
  name: JOB_NAMES.expireCheckoutSessions,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.expireCheckoutSessions].parse(value),

  queue: {
    retryLimit: 5,
    retryDelaySeconds: 5,
    retryBackoff: true,
    retryDelayMaxSeconds: 60,
    expireInSeconds: 120,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 3_600,
    deadLetter: true,
  },
});
