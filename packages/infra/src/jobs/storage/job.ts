import { JOB_NAMES, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const deleteStorageObjectJob = defineJob({
  name: JOB_NAMES.deleteStorageObject,

  parse: (value) =>
    JobPayloadSchemas[JOB_NAMES.deleteStorageObject].parse(value),

  queue: {
    retryLimit: 8,
    retryDelaySeconds: 15,
    retryDelayMaxSeconds: 300,
    expireInSeconds: 180,
    deadLetter: true,
  },
});