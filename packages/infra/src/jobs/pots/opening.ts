import {
  JOB_NAMES,
  type JobPayload,
  JobPayloadSchemas,
} from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const processPotOpeningJob = defineJob<
  JobPayload<typeof JOB_NAMES.processPotOpening>
>({
  name: JOB_NAMES.processPotOpening,
  parse: (value) =>
    JobPayloadSchemas[JOB_NAMES.processPotOpening].parse(value),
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

export const recoverPotOpeningsJob = defineJob<
  JobPayload<typeof JOB_NAMES.recoverPotOpenings>
>({
  name: JOB_NAMES.recoverPotOpenings,
  parse: (value) =>
    JobPayloadSchemas[JOB_NAMES.recoverPotOpenings].parse(value),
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