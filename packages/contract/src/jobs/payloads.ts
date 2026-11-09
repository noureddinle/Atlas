import type { z } from "zod";
import { EncryptedEmailJobSchema } from "./email/payload.js";
import { JOB_NAMES, type JobName } from "./names.js";
import { PublishOutboxPayloadSchema } from "./outbox/payload.js";

export const JobPayloadSchemas = {
  [JOB_NAMES.sendEmail]: EncryptedEmailJobSchema,
  [JOB_NAMES.publishOutbox]: PublishOutboxPayloadSchema,
} as const satisfies Record<JobName, z.ZodType<object>>;

export type JobPayloadByName = {
  [Name in JobName]: z.infer<(typeof JobPayloadSchemas)[Name]>;
};

export type JobPayload<Name extends JobName> = JobPayloadByName[Name];
