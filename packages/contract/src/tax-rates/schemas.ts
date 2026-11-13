import { z } from "zod";
import {
  BillingMinorAmountSchema,
  CatalogueDescriptionSchema,
  CatalogueNameSchema,
  EnvironmentModeSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const TaxRateDisplayNameSchema = CatalogueNameSchema;
export const TaxRateDescriptionSchema = CatalogueDescriptionSchema;

export const TaxRatePercentageSchema = z
  .string()
  .regex(
    /^(?:100(?:\.0{1,2})?|(?:0|[1-9][0-9]?)(?:\.[0-9]{1,2})?)$/,
    "Percentage must be a decimal string from 0 to 100 with at most 2 decimal places",
  )
  .refine((value) => value === value.trim(), "Percentage must not contain surrounding whitespace");

export const TaxRateCountrySchema = z
  .string()
  .length(2)
  .regex(/^[A-Z]{2}$/, "Country must contain two uppercase letters");

export const TaxCalculationSchema = z.enum(["manual", "rates"]);
export type TaxCalculation = z.infer<typeof TaxCalculationSchema>;

/** Omission inherits the containing document's default; null explicitly disables tax. */
export const TaxRateSelectionSchema = UuidSchema.nullable();
export type TaxRateSelection = z.infer<typeof TaxRateSelectionSchema>;

/** Legacy documents may omit configuration; rate-based responses declare their resolved default. */
export const TaxConfigurationSchema = z
  .strictObject({
    taxCalculation: TaxCalculationSchema.optional(),
    defaultTaxRateId: TaxRateSelectionSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.taxCalculation === "rates" && value.defaultTaxRateId === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["defaultTaxRateId"],
        message: "Rate-based documents require their resolved default, including explicit null",
      });
    }
    if (value.taxCalculation !== "rates" && value.defaultTaxRateId != null) {
      ctx.addIssue({
        code: "custom",
        path: ["taxCalculation"],
        message: "A configured tax rate requires rate-based calculation",
      });
    }
  });
export type TaxConfiguration = z.infer<typeof TaxConfigurationSchema>;

/** Frozen display and monetary values; never hydrate these fields from the current catalogue. */
export const TaxLineSnapshotSchema = z.strictObject({
  taxRateId: UuidSchema,
  displayName: TaxRateDisplayNameSchema,
  country: TaxRateCountrySchema,
  percentage: TaxRatePercentageSchema,
  inclusive: z.boolean(),
  taxableAmountMinor: BillingMinorAmountSchema,
  amountMinor: BillingMinorAmountSchema,
});
export type TaxLineSnapshot = z.infer<typeof TaxLineSnapshotSchema>;

export const TaxRateSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  displayName: TaxRateDisplayNameSchema,
  description: TaxRateDescriptionSchema.nullable(),
  percentage: TaxRatePercentageSchema,
  inclusive: z.boolean(),
  country: TaxRateCountrySchema,
  active: z.boolean(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export type TaxRate = z.infer<typeof TaxRateSchema>;
export type TaxRateDisplayName = z.infer<typeof TaxRateDisplayNameSchema>;
export type TaxRateDescription = z.infer<typeof TaxRateDescriptionSchema>;
export type TaxRatePercentage = z.infer<typeof TaxRatePercentageSchema>;
export type TaxRateCountry = z.infer<typeof TaxRateCountrySchema>;
