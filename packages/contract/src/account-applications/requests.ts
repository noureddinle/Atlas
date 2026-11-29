import { z } from "zod";
import { BillingPositiveMinorAmountSchema } from "../common/billing.js";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import {
  ApplicationActivitySchema,
  ApplicationAddressSchema,
  ApplicationCitySchema,
} from "./schemas.js";

export const AccountApplicationParamsSchema = MerchantParamsSchema.extend({
  applicationId: UuidSchema,
});
export type AccountApplicationParams = z.infer<typeof AccountApplicationParamsSchema>;

/** Legal identity is copied from the approved merchant; activity and city default to it. */
export const CreateAccountApplicationBodySchema = z.strictObject({
  activity: ApplicationActivitySchema.optional(),
  addressLine: ApplicationAddressSchema,
  city: ApplicationCitySchema.optional(),
  expectedMonthlyVolumeMinor: BillingPositiveMinorAmountSchema,
});
export type CreateAccountApplicationBody = z.infer<typeof CreateAccountApplicationBodySchema>;

export const UpdateAccountApplicationBodySchema = z
  .strictObject({
    activity: ApplicationActivitySchema.optional(),
    addressLine: ApplicationAddressSchema.optional(),
    city: ApplicationCitySchema.optional(),
    expectedMonthlyVolumeMinor: BillingPositiveMinorAmountSchema.optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one application field",
  );
export type UpdateAccountApplicationBody = z.infer<typeof UpdateAccountApplicationBodySchema>;

export const ListAccountApplicationsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
});
export type ListAccountApplicationsQuery = z.infer<typeof ListAccountApplicationsQuerySchema>;
