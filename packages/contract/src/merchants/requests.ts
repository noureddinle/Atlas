import { z } from "zod";
import { DisplayNameSchema, HttpsUrlSchema } from "../common/text.js";
import {
  MerchantTaxProfileSchema,
  MerchantTaxSettingsSchema,
  MerchantTypeSchema,
} from "./schemas.js";

export const CreateMerchantBodySchema = z.strictObject({
  type: MerchantTypeSchema,
  legalName: DisplayNameSchema,
  displayName: DisplayNameSchema,
  ice: z
    .string()
    .regex(/^[0-9]{15}$/)
    .optional(),
  rcNumber: z.string().min(1).max(64).optional(),
  aeNumber: z.string().min(1).max(64).optional(),
  activity: z.string().min(1).max(500).optional(),
  city: z.string().min(1).max(100).optional(),
  logoUrl: HttpsUrlSchema.optional(),
});
export type CreateMerchantBody = z.infer<typeof CreateMerchantBodySchema>;

export const UpdateMerchantProfileBodySchema = z
  .strictObject({
    displayName: DisplayNameSchema.optional(),
    activity: z.string().min(1).max(500).nullable().optional(),
    city: z.string().min(1).max(100).nullable().optional(),
    logoUrl: HttpsUrlSchema.nullable().optional(),
    taxProfile: MerchantTaxProfileSchema.optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one profile field",
  );
export type UpdateMerchantProfileBody = z.infer<typeof UpdateMerchantProfileBodySchema>;

export const UpdateMerchantDraftBodySchema = z
  .strictObject({
    legalName: DisplayNameSchema.optional(),
    ice: z
      .string()
      .regex(/^[0-9]{15}$/)
      .nullable()
      .optional(),
    rcNumber: z.string().min(1).max(64).nullable().optional(),
    aeNumber: z.string().min(1).max(64).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one legal identity field");
export type UpdateMerchantDraftBody = z.infer<typeof UpdateMerchantDraftBodySchema>;

export const UpdateMerchantTaxSettingsBodySchema = MerchantTaxSettingsSchema.pick({
  defaultTaxRateId: true,
});
export type UpdateMerchantTaxSettingsBody = z.infer<typeof UpdateMerchantTaxSettingsBodySchema>;
