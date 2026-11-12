import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { ProductSchema } from "./schemas.js";

export const ProductResponseSchema = z.strictObject({ product: ProductSchema });
export type ProductResponse = z.infer<typeof ProductResponseSchema>;
export const ProductListResponseSchema = pageSchema(ProductSchema);
export type ProductListResponse = z.infer<typeof ProductListResponseSchema>;
