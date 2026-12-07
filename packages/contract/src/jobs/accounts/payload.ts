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

export const ProcessMainAccountOpeningPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mainAccountOpeningId: UuidSchema,
});

export type ProcessMainAccountOpeningPayload = z.infer<
  typeof ProcessMainAccountOpeningPayloadSchema
>;

export const RecoverMainAccountOpeningsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({ staleBefore: TimestampSchema, afterMainAccountOpeningId: UuidSchema })
    .optional(),
});

export type RecoverMainAccountOpeningsPayload = z.infer<
  typeof RecoverMainAccountOpeningsPayloadSchema
>;
