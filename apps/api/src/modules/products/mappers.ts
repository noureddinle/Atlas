import type { Product as ProductDto } from "@atlas/contract";
import { ProductSchema } from "@atlas/contract";
import type { Product } from "@atlas/db";

export function toProductDto(product: Product): ProductDto {
  return ProductSchema.parse({
    id: product.id,
    merchantId: product.merchant_id,
    mode: product.mode,
    name: product.name,
    description: product.description,
    imageUrl: product.image_url,
    active: product.active,
    metadata: product.metadata,
    createdAt: product.created_at.toISOString(),
    updatedAt: product.updated_at.toISOString(),
  });
}
