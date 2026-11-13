import type { QueryKey } from "@tanstack/react-query";
import type { PriceListQuery } from "../../api/prices.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type PriceListFilters = Omit<PriceListQuery, "cursor">;

/** Prices are nested beneath a product, so every key carries the product id. */
export const priceKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "prices"],
  product: (scope: MerchantModeScope, productId: string): QueryKey => [
    ...priceKeys.all(scope),
    productId,
  ],
  lists: (scope: MerchantModeScope, productId: string): QueryKey => [
    ...priceKeys.product(scope, productId),
    "list",
  ],
  list: (scope: MerchantModeScope, productId: string, query: PriceListQuery): QueryKey => [
    ...priceKeys.lists(scope, productId),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope, productId: string): QueryKey => [
    ...priceKeys.product(scope, productId),
    "infinite",
  ],
  infinite: (scope: MerchantModeScope, productId: string, filters: PriceListFilters): QueryKey => [
    ...priceKeys.infiniteLists(scope, productId),
    filters,
  ],
  detail: (scope: MerchantModeScope, productId: string, priceId: string): QueryKey => [
    ...priceKeys.product(scope, productId),
    "detail",
    priceId,
  ],
};
