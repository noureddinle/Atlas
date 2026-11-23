import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

/** Scoped references only; amounts and routing come from the stored refund. */
export const ProcessRefundPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  refundId: UuidSchema,
});

export type ProcessRefundPayload = z.infer<typeof ProcessRefundPayloadSchema>;
