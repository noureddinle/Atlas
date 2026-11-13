import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

/** The worker loads the durable record and rechecks access when execution starts. */
export const ProcessAssistantJobPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  assistantJobId: UuidSchema,
});

export type ProcessAssistantJobPayload = z.infer<typeof ProcessAssistantJobPayloadSchema>;

/** Reference-free recovery wakeup for interrupted or abandoned assistant requests. */
export const RecoverAssistantJobsPayloadSchema = z.strictObject({ version: z.literal(1) });
export type RecoverAssistantJobsPayload = z.infer<typeof RecoverAssistantJobsPayloadSchema>;
