import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const processSubscriptionsJob = defineJob<JobPayload<typeof JOB_NAMES.processSubscriptions>>(
  {
    name: JOB_NAMES.processSubscriptions,

    parse: (value) => JobPayloadSchemas[JOB_NAMES.processSubscriptions].parse(value),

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
  },
);
