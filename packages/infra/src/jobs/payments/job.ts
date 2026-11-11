import type { JobPayload } from "@software/contract";
import { JOB_NAMES, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const processPaymentJob = defineJob<JobPayload<typeof JOB_NAMES.processPayment>>({
  name: JOB_NAMES.processPayment,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.processPayment].parse(value),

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
