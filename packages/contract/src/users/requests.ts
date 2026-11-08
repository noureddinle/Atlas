import { z } from "zod";
import { DisplayNameSchema, LocaleSchema, PhoneSchema } from "../common/text.js";

export const UpdateUserProfileBodySchema = z
  .strictObject({
    fullName: DisplayNameSchema.optional(),
    phone: PhoneSchema.nullable().optional(),
    preferredLang: LocaleSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one profile field");
export type UpdateUserProfileBody = z.infer<typeof UpdateUserProfileBodySchema>;
