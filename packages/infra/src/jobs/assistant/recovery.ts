import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const recoverAssistantJobsJob = defineJob<JobPayload<typeof JOB_NAMES.recoverAssistantJobs>>(
  {
    name: JOB_NAMES.recoverAssistantJobs,
    parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverAssistantJobs].parse(value),
    queue: {
      retryLimit: 2,
      retryDelaySeconds: 10,
      expireInSeconds: 60,
      retentionSeconds: 86_400,
      deleteAfterSeconds: 3_600,
    },
  },
);
