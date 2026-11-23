import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

export const ProcessPaymentPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  paymentId: UuidSchema,
});

export type ProcessPaymentPayload = z.infer<typeof ProcessPaymentPayloadSchema>;
