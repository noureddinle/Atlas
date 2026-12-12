import { JOB_NAMES, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const indexDocumentJob = defineJob({
  name: JOB_NAMES.indexDocument,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.indexDocument].parse(value),

  queue: {
    retryLimit: 5,
    retryDelaySeconds: 15,
    retryDelayMaxSeconds: 300,
    // A full PDF can require up to 32 sequential embedding requests.
    expireInSeconds: 45 * 60,
    deadLetter: true,
  },
});
