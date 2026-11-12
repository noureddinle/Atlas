import { z } from "zod";
import { MerchantModeParamsSchema, PaginationQuerySchema, UuidSchema } from "../common/index.js";
import {
  ProductDescriptionSchema,
  ProductImageUrlSchema,
  ProductMetadataSchema,
  ProductNameSchema,
} from "./schemas.js";

export const ProductParamsSchema = MerchantModeParamsSchema.extend({ productId: UuidSchema });
export type ProductParams = z.infer<typeof ProductParamsSchema>;
export const CreateProductBodySchema = z.strictObject({
  name: ProductNameSchema,
  description: ProductDescriptionSchema.nullable().optional(),
  imageUrl: ProductImageUrlSchema.nullable().optional(),
  metadata: ProductMetadataSchema.optional(),
});
export type CreateProductBody = z.infer<typeof CreateProductBodySchema>;
export const UpdateProductBodySchema = CreateProductBodySchema.partial().refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  "Provide at least one product field",
);
export type UpdateProductBody = z.infer<typeof UpdateProductBodySchema>;
export const ChangeProductStatusBodySchema = z.strictObject({ active: z.boolean() });
export type ChangeProductStatusBody = z.infer<typeof ChangeProductStatusBodySchema>;
export const ListProductsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
});
export type ListProductsQuery = z.infer<typeof ListProductsQuerySchema>;
