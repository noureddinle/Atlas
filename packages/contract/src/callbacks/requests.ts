import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";

export const PaymentCallbackParamsSchema = z.strictObject({
  paymentId: UuidSchema,
});

export type PaymentCallbackParams = z.infer<
  typeof PaymentCallbackParamsSchema
>;