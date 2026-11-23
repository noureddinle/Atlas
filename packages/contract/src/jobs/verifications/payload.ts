import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

const scope = {
  merchantId: UuidSchema,
  paymentProviderId: z.number().int().min(1).max(32767),
  verificationId: UuidSchema,
};

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ProcessAccountVerificationPayloadSchema = z.strictObject({
  ...scope,
  version: z.literal(1),
  accountId: UuidSchema,
});

export type ProcessAccountVerificationPayload = z.infer<
  typeof ProcessAccountVerificationPayloadSchema
>;

export const ProcessVerificationCasePayloadSchema = z
  .strictObject({
    version: z.literal(1),
    merchantId: UuidSchema,
    verificationId: UuidSchema,
    operation: z.enum(["dispatch", "sync", "renew"]),
    webhookEventId: UuidSchema.optional(),
    linkRequestId: UuidSchema.optional(),
  })
  .refine(
    (p) => (p.operation === "renew") === (p.linkRequestId !== undefined),
    "Renewal requires its durable request identifier",
  );
export type ProcessVerificationCasePayload = z.infer<typeof ProcessVerificationCasePayloadSchema>;
export const RecoverVerificationCasesPayloadSchema = z.strictObject({ version: z.literal(1) });
