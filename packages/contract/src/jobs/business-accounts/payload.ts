import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { UuidSchema } from "../../common/identifiers.js";

/** Scoped references only; partner facts come from authenticated results. */
export const ProcessAccountApplicationPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  applicationId: UuidSchema,
});

export type ProcessAccountApplicationPayload = z.infer<
  typeof ProcessAccountApplicationPayloadSchema
>;

export const RecoverAccountApplicationsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({ staleBefore: TimestampSchema, afterApplicationId: UuidSchema })
    .optional(),
});

export type RecoverAccountApplicationsPayload = z.infer<
  typeof RecoverAccountApplicationsPayloadSchema
>;

export const ProcessBusinessAccountOpeningPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  businessAccountId: UuidSchema,
});

export type ProcessBusinessAccountOpeningPayload = z.infer<
  typeof ProcessBusinessAccountOpeningPayloadSchema
>;

export const RecoverBusinessAccountOpeningsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({ staleBefore: TimestampSchema, afterBusinessAccountId: UuidSchema })
    .optional(),
});

export type RecoverBusinessAccountOpeningsPayload = z.infer<
  typeof RecoverBusinessAccountOpeningsPayloadSchema
>;
