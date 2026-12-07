import { z } from "zod";
import { BillingPositiveMinorAmountSchema } from "../common/billing.js";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantTypeSchema } from "../merchants/schemas.js";

export const AccountApplicationStatusSchema = z.enum([
  "draft",
  "submitted",
  "under_review",
  "approved",
  "rejected",
]);
export type AccountApplicationStatus = z.infer<typeof AccountApplicationStatusSchema>;

export const MainAccountOpeningStatusSchema = z.enum(["opening", "active", "failed"]);
export type MainAccountOpeningStatus = z.infer<typeof MainAccountOpeningStatusSchema>;

const textField = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/\S/)
    .refine(
      // biome-ignore lint/suspicious/noControlCharactersInRegex: business details must not contain control characters
      (value) => !/[\u0000-\u001f\u007f]/.test(value),
      "Business details must not contain control characters",
    );

export const ApplicationActivitySchema = textField(200);
export const ApplicationAddressSchema = textField(300);
export const ApplicationCitySchema = textField(100);

/** The partner opening record created from an approved application. */
export const MainAccountOpeningSummarySchema = z.strictObject({
  id: UuidSchema,
  status: MainAccountOpeningStatusSchema,
  /** Set only once the partner confirms the opening. */
  mainAccountId: UuidSchema.nullable(),
});
export type MainAccountOpeningSummary = z.infer<typeof MainAccountOpeningSummarySchema>;

export const AccountApplicationSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  status: AccountApplicationStatusSchema,
  businessType: MerchantTypeSchema,
  legalName: z.string().min(1).max(200),
  registrationNumber: z.string().min(1).max(64),
  taxIdentifier: z.string().min(1).max(64).nullable(),
  activity: ApplicationActivitySchema,
  addressLine: ApplicationAddressSchema,
  city: ApplicationCitySchema,
  expectedMonthlyVolumeMinor: BillingPositiveMinorAmountSchema,
  mainAccountOpening: MainAccountOpeningSummarySchema.nullable(),
  submittedAt: TimestampSchema.nullable(),
  underReviewAt: TimestampSchema.nullable(),
  decidedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type AccountApplication = z.infer<typeof AccountApplicationSchema>;
