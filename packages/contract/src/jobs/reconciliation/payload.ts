import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ReconcileProviderPayloadSchema = z.strictObject({
  version: z.literal(1),
  paymentProviderId: z.number().int().min(1).max(32767),
  mode: EnvironmentModeSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  statementReference: z.string().regex(/^[!-~]{1,255}$/),
  runKey: z.string().regex(/^[!-~]{1,255}$/),
});

export type ReconcileProviderPayload = z.infer<typeof ReconcileProviderPayloadSchema>;
