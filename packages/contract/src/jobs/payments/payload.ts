import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { UuidSchema } from "../../common/identifiers.js";

export const ProcessPaymentPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  paymentId: UuidSchema,
});

export type ProcessPaymentPayload = z.infer<typeof ProcessPaymentPayloadSchema>;

export const RecoverPaymentsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({
      staleBefore: TimestampSchema,
      afterPaymentId: UuidSchema,
    })
    .optional(),
});

export type RecoverPaymentsPayload = z.infer<typeof RecoverPaymentsPayloadSchema>;
