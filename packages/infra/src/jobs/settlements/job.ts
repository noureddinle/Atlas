import type { JobPayload } from "@software/contract";
import { JOB_NAMES, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const importSettlementJob = defineJob<JobPayload<typeof JOB_NAMES.importSettlement>>({
  name: JOB_NAMES.importSettlement,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.importSettlement].parse(value),
  queue: {
    retryLimit: 5,
    retryDelaySeconds: 5,
    retryBackoff: true,
    retryDelayMaxSeconds: 60,
    expireInSeconds: 120,
    retentionSeconds: 1_209_600,
    deleteAfterSeconds: 604_800,
    deadLetter: true,
  },
});
