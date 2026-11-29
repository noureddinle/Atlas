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

export const processBusinessAccountOpeningJob = defineJob<
  JobPayload<typeof JOB_NAMES.processBusinessAccountOpening>
>({
  name: JOB_NAMES.processBusinessAccountOpening,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.processBusinessAccountOpening].parse(value),
  queue: processing,
});

export const recoverBusinessAccountOpeningsJob = defineJob<
  JobPayload<typeof JOB_NAMES.recoverBusinessAccountOpenings>
>({
  name: JOB_NAMES.recoverBusinessAccountOpenings,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.recoverBusinessAccountOpenings].parse(value),
  queue: recovery,
});
