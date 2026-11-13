import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

const scope = {
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  paymentProviderId: z.number().int().min(1).max(32767),
  verificationId: UuidSchema,
};

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
const CurrentPayloadSchema = z.strictObject({
  ...scope,
  version: z.literal(2),
  accountId: UuidSchema,
});

// Jobs queued before the accounts rename must still complete on the same queue.
const PreviousPayloadSchema = z
  .strictObject({ ...scope, version: z.literal(1), bankAccountId: UuidSchema })
  .transform(({ bankAccountId, ...value }) => ({
    ...value,
    version: 2 as const,
    accountId: bankAccountId,
  }));

export const ProcessAccountVerificationPayloadSchema = z.union([
  CurrentPayloadSchema,
  PreviousPayloadSchema,
]);

export type ProcessAccountVerificationPayload = z.infer<
  typeof ProcessAccountVerificationPayloadSchema
>;
