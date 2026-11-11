import type { JobPayload } from "@software/contract";
import { JOB_NAMES, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const processBankVerificationJob = defineJob<
  JobPayload<typeof JOB_NAMES.processBankVerification>
>({
  name: JOB_NAMES.processBankVerification,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.processBankVerification].parse(value),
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
