import { z } from "zod";
import { MemberRoleSchema } from "../common/access.js";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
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

export const MerchantVatStatusSchema = z.enum(["unknown", "registered", "exempt", "out_of_scope"]);
export type MerchantVatStatus = z.infer<typeof MerchantVatStatusSchema>;

function merchantTaxTextSchema(maxLength: number) {
  return z
    .string()
    .min(1)
    .refine(
      (value) =>
        value.trim().length > 0 && [...value].length <= maxLength && !/\p{Cc}/u.test(value),
      `Value must contain 1-${maxLength} characters without controls`,
    );
}

export const MerchantIdentifiantFiscalSchema = merchantTaxTextSchema(64);
export const MerchantVatExemptionReasonSchema = merchantTaxTextSchema(1000);
export const MerchantVatExemptionReferenceSchema = merchantTaxTextSchema(255);

export const MerchantTaxProfileSchema = z
  .strictObject({
    identifiantFiscal: MerchantIdentifiantFiscalSchema.nullable(),
    vatStatus: MerchantVatStatusSchema,
    vatExemptionReason: MerchantVatExemptionReasonSchema.nullable(),
    vatExemptionReference: MerchantVatExemptionReferenceSchema.nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.vatStatus === "registered" && value.identifiantFiscal === null) {
      ctx.addIssue({
        code: "custom",
        path: ["identifiantFiscal"],
        message: "Registered merchants require a fiscal identifier",
      });
    }

    const exempt = value.vatStatus === "exempt" || value.vatStatus === "out_of_scope";

    if (exempt) {
      if (value.vatExemptionReason === null) {
        ctx.addIssue({
          code: "custom",
          path: ["vatExemptionReason"],
          message: "Provide the reason VAT does not apply",
        });
      }
      return;
    }

    for (const field of ["vatExemptionReason", "vatExemptionReference"] as const) {
      if (value[field] !== null) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "Exemption details require exempt or out-of-scope VAT status",
        });
      }
    }
  });
export type MerchantTaxProfile = z.infer<typeof MerchantTaxProfileSchema>;

export const MerchantSchema = MerchantTaxProfileSchema.safeExtend({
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

export const MerchantTaxSettingsSchema = z.strictObject({
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  defaultTaxRateId: UuidSchema.nullable(),
});
export type MerchantTaxSettings = z.infer<typeof MerchantTaxSettingsSchema>;
