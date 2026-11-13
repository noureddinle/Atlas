import type { JobPayload } from "@software/contract";
import { JOB_NAMES, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const processAssistantJob = defineJob<JobPayload<typeof JOB_NAMES.processAssistantJob>>({
  name: JOB_NAMES.processAssistantJob,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.processAssistantJob].parse(value),

  queue: {
    policy: "exclusive",
    retryLimit: 2,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retryDelayMaxSeconds: 60,
    expireInSeconds: 300,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 86_400,
    deadLetter: true,
  },
});
