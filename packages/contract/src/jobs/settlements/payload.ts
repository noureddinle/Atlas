import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ImportSettlementPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  paymentProviderId: z.number().int().min(1).max(32767),
  providerReference: z.string().regex(/^[!-~]{1,255}$/),
});

export type ImportSettlementPayload = z.infer<typeof ImportSettlementPayloadSchema>;
