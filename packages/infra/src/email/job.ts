import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@software/contract";
import { defineJob } from "../queue/definition.js";

export const emailJob = defineJob<JobPayload<typeof JOB_NAMES.sendEmail>>({
  name: JOB_NAMES.sendEmail,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.sendEmail].parse(value),
  queue: {
    retryLimit: 5,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retryDelayMaxSeconds: 300,
    expireInSeconds: 60,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 3_600,
    deadLetter: true,
  },
});
export function emailEncryptionOptions(id: string) {
  return { context: "email_message", aad: `email:v1:${id}` };
}
