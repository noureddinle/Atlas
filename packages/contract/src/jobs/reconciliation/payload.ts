import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

const scope = {
  paymentProviderId: z.number().int().min(1).max(32767),
  currency: z.string().regex(/^[A-Z]{3}$/),
  statementReference: z.string().regex(/^[!-~]{1,255}$/),
  runKey: z.string().regex(/^[!-~]{1,255}$/),
};

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ReconcileProviderPayloadSchema = z.strictObject({ version: z.literal(1), ...scope });

export type ReconcileProviderPayload = z.infer<typeof ReconcileProviderPayloadSchema>;

/** One Main or pot account against the partner statement for that account. */
export const ReconcileAccountPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  accountId: UuidSchema,
  statementReference: scope.statementReference,
  runKey: scope.runKey,
});

export type ReconcileAccountPayload = z.infer<typeof ReconcileAccountPayloadSchema>;
