import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { EmailSchema } from "../common/text.js";

export const InvitationRoleSchema = z.enum(["admin", "developer", "viewer"]);
export type InvitationRole = z.infer<typeof InvitationRoleSchema>;

export const InvitationSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  email: EmailSchema,
  role: InvitationRoleSchema,
  status: z.enum(["pending", "accepted", "revoked", "expired"]),
  createdAt: TimestampSchema,
  expiresAt: TimestampSchema,
});
export type Invitation = z.infer<typeof InvitationSchema>;
