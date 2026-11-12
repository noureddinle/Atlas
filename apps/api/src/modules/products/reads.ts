import type { ListProductsQuery, ProductListResponse, ProductResponse } from "@software/contract";
import { ListProductsQuerySchema, productsContract } from "@software/contract";
import type { DatabaseClient, ListProductsInput } from "@software/db";
import { findProductById, listProducts } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../../middleware/index.js";
import type { ProductsCache } from "./cache.js";
import { toProductDto } from "./mappers.js";
import { parseProductId } from "./validation.js";

export interface ProductsReadServiceOptions {
  db: DatabaseClient;
  cache?: ProductsCache;
}

export function createProductsReadService({ db, cache }: ProductsReadServiceOptions) {
  async function authorizeRead(context: AuthContext | null, operation: "list" | "get") {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, productsContract[operation].config.access);

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListProductsQuery,
  ): Promise<ProductListResponse> {
    const scope = await authorizeRead(context, "list");
    const parsed = ListProductsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid product filters.");
    }

    const cursor = parsed.data.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findProductById(db, {
        ...scope,
        product_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid product cursor.");
    }

    const input: ListProductsInput = {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(parsed.data.active === undefined ? {} : { active: parsed.data.active === "true" }),
      ...(cursor === undefined ? {} : { after_product_id: cursor }),
    };

    async function load(): Promise<ProductListResponse> {
      const page = await listProducts(db, input);
      return { items: page.items.map(toProductDto), nextCursor: page.next_cursor };
    }

    return cache ? cache.getOrLoadList(input, load) : load();
  }

  async function get(context: AuthContext | null, productId: string): Promise<ProductResponse> {
    const scope = await authorizeRead(context, "get");

    const target = {
      ...scope,
      product_id: parseProductId(productId),
    };

    async function load(): Promise<ProductResponse> {
      const product = await findProductById(db, target);
      if (!product) {
        throw new AppError("not_found", "Product not found.");
      }

      return { product: toProductDto(product) };
    }

    return cache ? cache.getOrLoad(target, load) : load();
  }

  return { list, get };
}

export type ProductsReadService = ReturnType<typeof createProductsReadService>;
