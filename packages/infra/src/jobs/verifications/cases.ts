import { JOB_NAMES, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const processVerificationCaseJob = defineJob({
  name: JOB_NAMES.processVerificationCase,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.processVerificationCase].parse(value),
  queue: {
    retryLimit: 8,
    retryDelaySeconds: 15,
    retryDelayMaxSeconds: 120,
    expireInSeconds: 90,
    deadLetter: true,
  },
});
export const recoverVerificationCasesJob = defineJob({
  name: JOB_NAMES.recoverVerificationCases,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverVerificationCases].parse(value),
  queue: { policy: "singleton", expireInSeconds: 120, deadLetter: true },
});
