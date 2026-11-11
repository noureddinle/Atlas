import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ProcessPayoutPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  payoutId: UuidSchema,
});

export type ProcessPayoutPayload = z.infer<typeof ProcessPayoutPayloadSchema>;
