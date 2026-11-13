import { z } from "zod";
import { MerchantModeParamsSchema, PaginationQuerySchema, UuidSchema } from "../common/index.js";
import {
  TaxRateCountrySchema,
  TaxRateDescriptionSchema,
  TaxRateDisplayNameSchema,
  TaxRatePercentageSchema,
} from "./schemas.js";

export const TaxRateParamsSchema = MerchantModeParamsSchema.extend({
  taxRateId: UuidSchema,
});
export type TaxRateParams = z.infer<typeof TaxRateParamsSchema>;

export const CreateTaxRateBodySchema = z.strictObject({
  displayName: TaxRateDisplayNameSchema,
  description: TaxRateDescriptionSchema.nullable().optional(),
  percentage: TaxRatePercentageSchema,
  inclusive: z.boolean(),
  country: TaxRateCountrySchema.optional(),
});
export type CreateTaxRateBody = z.infer<typeof CreateTaxRateBodySchema>;

export const UpdateTaxRateBodySchema = z
  .strictObject({
    displayName: TaxRateDisplayNameSchema.optional(),
    description: TaxRateDescriptionSchema.nullable().optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one tax rate field",
  );
export type UpdateTaxRateBody = z.infer<typeof UpdateTaxRateBodySchema>;

export const ListTaxRatesQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
});
export type ListTaxRatesQuery = z.infer<typeof ListTaxRatesQuerySchema>;
