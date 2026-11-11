import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

export const ProcessPaymentPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  paymentId: UuidSchema,
});

export type ProcessPaymentPayload = z.infer<typeof ProcessPaymentPayloadSchema>;
