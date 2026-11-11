import { z } from "zod";
import { EnvironmentModeSchema } from "../../common/environment.js";
import { UuidSchema } from "../../common/identifiers.js";

/** Scoped references only; amounts and routing come from the stored refund. */
export const ProcessRefundPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  refundId: UuidSchema,
});

export type ProcessRefundPayload = z.infer<typeof ProcessRefundPayloadSchema>;
