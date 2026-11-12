import { z } from "zod";
import {
  CatalogueDescriptionSchema,
  CatalogueMetadataSchema,
  CatalogueNameSchema,
  EnvironmentModeSchema,
  HttpUrlSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const ProductNameSchema = CatalogueNameSchema;
export const ProductDescriptionSchema = CatalogueDescriptionSchema;
export const ProductMetadataSchema = CatalogueMetadataSchema;

export const ProductImageUrlSchema = HttpUrlSchema.refine((value) => {
  if (/\s|\p{Cc}|\\/u.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.href.length <= 2048;
  } catch {
    return false;
  }
}, "Product image must be an HTTPS URL within 2048 characters without whitespace or controls");

export const ProductSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  name: ProductNameSchema,
  description: ProductDescriptionSchema.nullable(),
  imageUrl: ProductImageUrlSchema.nullable(),
  active: z.boolean(),
  metadata: ProductMetadataSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Product = z.infer<typeof ProductSchema>;

export type ProductName = z.infer<typeof ProductNameSchema>;
export type ProductDescription = z.infer<typeof ProductDescriptionSchema>;
export type ProductMetadata = z.infer<typeof ProductMetadataSchema>;
export type ProductImageUrl = z.infer<typeof ProductImageUrlSchema>;
