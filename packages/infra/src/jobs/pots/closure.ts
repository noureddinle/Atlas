import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const processPotClosureJob = defineJob<JobPayload<typeof JOB_NAMES.processPotClosure>>({
  name: JOB_NAMES.processPotClosure,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.processPotClosure].parse(value),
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

export const recoverPotClosuresJob = defineJob<JobPayload<typeof JOB_NAMES.recoverPotClosures>>({
  name: JOB_NAMES.recoverPotClosures,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverPotClosures].parse(value),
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
