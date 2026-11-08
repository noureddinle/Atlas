import { z } from "zod";
import { MemberRoleSchema } from "../common/access.js";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { DisplayNameSchema, EmailSchema } from "../common/text.js";

export const MembershipSchema = z.strictObject({
  merchantId: UuidSchema,
  userId: UuidSchema,
  role: MemberRoleSchema,
  fullName: DisplayNameSchema,
  email: EmailSchema,
  createdAt: TimestampSchema,
});
export type Membership = z.infer<typeof MembershipSchema>;
