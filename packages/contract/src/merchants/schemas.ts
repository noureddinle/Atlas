import { z } from "zod";
import { MemberRoleSchema } from "../common/access.js";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { DisplayNameSchema, HttpsUrlSchema } from "../common/text.js";

export const MerchantTypeSchema = z.enum(["auto_entrepreneur", "company"]);
export type MerchantType = z.infer<typeof MerchantTypeSchema>;

export const MerchantStatusSchema = z.enum([
  "draft",
  "submitted",
  "under_review",
  "approved",
  "rejected",
  "suspended",
]);
export type MerchantStatus = z.infer<typeof MerchantStatusSchema>;

export const MerchantSchema = z.strictObject({
  id: UuidSchema,
  type: MerchantTypeSchema,
  status: MerchantStatusSchema,
  legalName: DisplayNameSchema,
  displayName: DisplayNameSchema,
  ice: z.string().max(32).nullable(),
  rcNumber: z.string().max(64).nullable(),
  aeNumber: z.string().max(64).nullable(),
  activity: z.string().max(500).nullable(),
  city: z.string().max(100).nullable(),
  logoUrl: HttpsUrlSchema.nullable(),
  approvedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Merchant = z.infer<typeof MerchantSchema>;

export const MerchantMembershipSchema = z.strictObject({
  merchant: MerchantSchema,
  role: MemberRoleSchema,
});
export type MerchantMembership = z.infer<typeof MerchantMembershipSchema>;
