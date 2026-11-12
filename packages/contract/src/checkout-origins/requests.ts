import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { CheckoutOriginValueSchema } from "./schemas.js";

export const CheckoutOriginParamsSchema = MerchantModeParamsSchema.extend({
  checkoutOriginId: UuidSchema,
});
export type CheckoutOriginParams = z.infer<typeof CheckoutOriginParamsSchema>;

export const CreateCheckoutOriginBodySchema = z.strictObject({
  origin: CheckoutOriginValueSchema,
});
export type CreateCheckoutOriginBody = z.infer<typeof CreateCheckoutOriginBodySchema>;

export const UpdateCheckoutOriginBodySchema = z.strictObject({
  active: z.boolean(),
});
export type UpdateCheckoutOriginBody = z.infer<typeof UpdateCheckoutOriginBodySchema>;

export const ListCheckoutOriginsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
});
export type ListCheckoutOriginsQuery = z.infer<typeof ListCheckoutOriginsQuerySchema>;
