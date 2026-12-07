import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

const processing = {
  retryLimit: 5,
  retryDelaySeconds: 5,
  retryBackoff: true,
  retryDelayMaxSeconds: 60,
  expireInSeconds: 120,
  retentionSeconds: 1_209_600,
  deleteAfterSeconds: 604_800,
  deadLetter: true,
} as const;

const recovery = {
  retryLimit: 2,
  retryDelaySeconds: 10,
  retryBackoff: true,
  retryDelayMaxSeconds: 60,
  expireInSeconds: 60,
  retentionSeconds: 86_400,
  deleteAfterSeconds: 3_600,
  deadLetter: true,
} as const;

export const processAccountApplicationJob = defineJob<
  JobPayload<typeof JOB_NAMES.processAccountApplication>
>({
  name: JOB_NAMES.processAccountApplication,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.processAccountApplication].parse(value),
  queue: processing,
});

export const recoverAccountApplicationsJob = defineJob<
  JobPayload<typeof JOB_NAMES.recoverAccountApplications>
>({
  name: JOB_NAMES.recoverAccountApplications,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverAccountApplications].parse(value),
  queue: recovery,
});

export const processMainAccountOpeningJob = defineJob<
  JobPayload<typeof JOB_NAMES.processMainAccountOpening>
>({
  name: JOB_NAMES.processMainAccountOpening,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.processMainAccountOpening].parse(value),
  queue: processing,
});

export const recoverMainAccountOpeningsJob = defineJob<
  JobPayload<typeof JOB_NAMES.recoverMainAccountOpenings>
>({
  name: JOB_NAMES.recoverMainAccountOpenings,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverMainAccountOpenings].parse(value),
  queue: recovery,
});
