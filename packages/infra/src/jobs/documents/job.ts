import { JOB_NAMES, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const indexDocumentJob = defineJob({
  name: JOB_NAMES.indexDocument,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.indexDocument].parse(value),

  queue: {
    retryLimit: 5,
    retryDelaySeconds: 15,
    retryDelayMaxSeconds: 300,
    expireInSeconds: 180,
    deadLetter: true,
  },
});