import {
  JOB_NAMES,
  type JobPayload,
  JobPayloadSchemas,
} from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const recoverPayoutsJob = defineJob<
  JobPayload<typeof JOB_NAMES.recoverPayouts>
>({
  name: JOB_NAMES.recoverPayouts,
  parse: (value) =>
    JobPayloadSchemas[JOB_NAMES.recoverPayouts].parse(value),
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