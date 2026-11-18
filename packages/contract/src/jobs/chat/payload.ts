import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

/** The worker loads the durable record and rechecks access when execution starts. */
export const ProcessChatRunPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  chatRunId: UuidSchema,
});

export type ProcessChatRunPayload = z.infer<typeof ProcessChatRunPayloadSchema>;

/** Reference-free recovery wakeup for interrupted or abandoned chat requests. */
export const RecoverChatRunsPayloadSchema = z.strictObject({ version: z.literal(1) });
export type RecoverChatRunsPayload = z.infer<typeof RecoverChatRunsPayloadSchema>;
