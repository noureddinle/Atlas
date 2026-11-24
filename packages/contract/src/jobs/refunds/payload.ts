import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { UuidSchema } from "../../common/identifiers.js";

export const ProcessRefundPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  refundId: UuidSchema,
});

export type ProcessRefundPayload = z.infer<typeof ProcessRefundPayloadSchema>;

export const RecoverRefundsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({
      staleBefore: TimestampSchema,
      afterRefundId: UuidSchema,
    })
    .optional(),
});

export type RecoverRefundsPayload = z.infer<typeof RecoverRefundsPayloadSchema>;
