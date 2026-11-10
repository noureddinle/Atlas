import {
  JOB_NAMES,
  type JobPayload,
  JobPayloadSchemas,
} from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const processPaymentCallbacksJob = defineJob<
  JobPayload<typeof JOB_NAMES.processPaymentCallbacks>
>({
  name: JOB_NAMES.processPaymentCallbacks,

  parse: (value) =>
    JobPayloadSchemas[JOB_NAMES.processPaymentCallbacks].parse(value),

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