import type {
  ChangeProductStatusBody,
  CreateProductBody,
  ProductResponse,
  UpdateProductBody,
} from "@software/contract";
import {
  ChangeProductStatusBodySchema,
  CreateProductBodySchema,
  ProductResponseSchema,
  productsContract,
  UpdateProductBodySchema,
} from "@software/contract";
import type { DatabaseClient, ProductTarget } from "@software/db";
import { changeProductStatus, createProduct, ProductError, updateProduct } from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../../middleware/index.js";
import type { ProductsCache } from "./cache.js";
import { toProductDto } from "./mappers.js";
import { parseProductId } from "./validation.js";

export interface ProductsWriteServiceOptions {
  db: DatabaseClient;
  cache?: ProductsCache;
}

function throwProductError(error: unknown): never {
  if (error instanceof ProductError) {
    switch (error.code) {
      case "merchant_not_found":
      case "product_not_found":
        throw new AppError("not_found", "Product not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot configure products in this mode.");
    }
  }

  throw error;
}

export function createProductsWriteService({ db, cache }: ProductsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateProductBody,
    key: string,
  ): Promise<ProductResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateProductBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid product details.");
    }

    const input = parsed.data;
    const route = productsContract.create;

    try {
      const response = await executeIdempotently<ProductResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: ProductResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const product = await createProduct(trx, {
            ...access.scope,
            actor: access.actor,
            name: input.name,
            description: input.description ?? null,
            image_url: input.imageUrl ?? null,
            metadata: input.metadata ?? {},
          });

          return { product: toProductDto(product) };
        },
      });
      await cache?.invalidate(access.scope);

      return response;
    } catch (error) {
      throwProductError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    productId: string,
    body: UpdateProductBody,
    key: string,
  ): Promise<ProductResponse> {
    const access = requireMerchantActor(context);
    const target: ProductTarget = {
      ...access.scope,
      product_id: parseProductId(productId),
    };
    const parsed = UpdateProductBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid product update.");
    }

    const input = parsed.data;
    const route = productsContract.update;

    try {
      const response = await executeIdempotently<ProductResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":productId", target.product_id),
        body: input,
        responseCode: 200,
        responseSchema: ProductResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const product = await updateProduct(trx, {
            ...target,
            actor: access.actor,
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description }),
            ...(input.imageUrl === undefined ? {} : { image_url: input.imageUrl }),
            ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
          });

          return { product: toProductDto(product) };
        },
      });
      await cache?.invalidate(access.scope);

      return response;
    } catch (error) {
      throwProductError(error);
    }
  }

  async function changeStatus(
    context: AuthContext | null,
    productId: string,
    body: ChangeProductStatusBody,
    key: string,
  ): Promise<ProductResponse> {
    const access = requireMerchantActor(context);
    const target: ProductTarget = {
      ...access.scope,
      product_id: parseProductId(productId),
    };
    const parsed = ChangeProductStatusBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid product status.");
    }

    const input = parsed.data;
    const route = productsContract.changeStatus;

    try {
      const response = await executeIdempotently<ProductResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":productId", target.product_id),
        body: input,
        responseCode: 200,
        responseSchema: ProductResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const product = await changeProductStatus(trx, {
            ...target,
            actor: access.actor,
            active: input.active,
          });

          return { product: toProductDto(product) };
        },
      });
      await cache?.invalidate(access.scope);

      return response;
    } catch (error) {
      throwProductError(error);
    }
  }

  return { create, update, changeStatus };
}

export type ProductsWriteService = ReturnType<typeof createProductsWriteService>;
