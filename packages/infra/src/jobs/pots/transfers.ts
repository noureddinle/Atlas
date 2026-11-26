import {
  JOB_NAMES,
  type JobPayload,
  JobPayloadSchemas,
} from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const processPotTransferJob = defineJob<
  JobPayload<typeof JOB_NAMES.processPotTransfer>
>({
  name: JOB_NAMES.processPotTransfer,
  parse: (value) =>
    JobPayloadSchemas[JOB_NAMES.processPotTransfer].parse(value),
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

export const recoverPotTransfersJob = defineJob<
  JobPayload<typeof JOB_NAMES.recoverPotTransfers>
>({
  name: JOB_NAMES.recoverPotTransfers,
  parse: (value) =>
    JobPayloadSchemas[JOB_NAMES.recoverPotTransfers].parse(value),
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