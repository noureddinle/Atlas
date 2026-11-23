import type { JobPayload } from "@atlas/contract";
import { JOB_NAMES, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const processChatRunJob = defineJob<JobPayload<typeof JOB_NAMES.processChatRun>>({
  name: JOB_NAMES.processChatRun,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.processChatRun].parse(value),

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
