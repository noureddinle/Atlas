import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { SequenceIdSchema, UuidSchema } from "../common/identifiers.js";

export const MerchantAuditLogSchema = z.strictObject({
  id: SequenceIdSchema,
  merchantId: UuidSchema,
  action: z.string().min(1).max(100),
  actorKind: z.enum(["user", "api_key", "system", "worker"]),
  createdAt: TimestampSchema,
});
export type MerchantAuditLog = z.infer<typeof MerchantAuditLogSchema>;
