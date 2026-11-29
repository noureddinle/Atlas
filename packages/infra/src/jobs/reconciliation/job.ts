import type { JobPayload } from "@atlas/contract";
import { JOB_NAMES, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const reconcileProviderJob = defineJob<JobPayload<typeof JOB_NAMES.reconcileProvider>>({
  name: JOB_NAMES.reconcileProvider,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.reconcileProvider].parse(value),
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

export const reconcileAccountJob = defineJob<JobPayload<typeof JOB_NAMES.reconcileAccount>>({
  name: JOB_NAMES.reconcileAccount,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.reconcileAccount].parse(value),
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
