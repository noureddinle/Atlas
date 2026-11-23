import { z } from "zod";

const scope = {
  paymentProviderId: z.number().int().min(1).max(32767),
  currency: z.string().regex(/^[A-Z]{3}$/),
  statementReference: z.string().regex(/^[!-~]{1,255}$/),
  runKey: z.string().regex(/^[!-~]{1,255}$/),
};

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ReconcileProviderPayloadSchema = z.strictObject({ version: z.literal(1), ...scope });

export type ReconcileProviderPayload = z.infer<typeof ReconcileProviderPayloadSchema>;
