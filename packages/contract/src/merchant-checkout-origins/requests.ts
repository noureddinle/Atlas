import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { CheckoutOriginSchema } from "./schemas.js";

export const MerchantCheckoutOriginParamsSchema = MerchantModeParamsSchema.extend({
  checkoutOriginId: UuidSchema,
});
export type MerchantCheckoutOriginParams = z.infer<
  typeof MerchantCheckoutOriginParamsSchema
>;

export const CreateMerchantCheckoutOriginBodySchema = z.strictObject({
  origin: CheckoutOriginSchema,
});
export type CreateMerchantCheckoutOriginBody = z.infer<
  typeof CreateMerchantCheckoutOriginBodySchema
>;

export const UpdateMerchantCheckoutOriginBodySchema = z.strictObject({
  active: z.boolean(),
});
export type UpdateMerchantCheckoutOriginBody = z.infer<
  typeof UpdateMerchantCheckoutOriginBodySchema
>;

export const ListMerchantCheckoutOriginsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
});
export type ListMerchantCheckoutOriginsQuery = z.infer<
  typeof ListMerchantCheckoutOriginsQuerySchema
>;