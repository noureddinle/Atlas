import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { DisplayNameSchema, EmailSchema, LocaleSchema, PhoneSchema } from "../common/text.js";

export const UserSchema = z.strictObject({
  id: UuidSchema,
  email: EmailSchema,
  fullName: DisplayNameSchema,
  phone: PhoneSchema.nullable(),
  preferredLang: LocaleSchema,
  emailVerifiedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type User = z.infer<typeof UserSchema>;
