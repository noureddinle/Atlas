import type { QueryKey } from "@tanstack/react-query";
import type { ProductListQuery } from "../../api/products.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

/** Infinite lists page with server cursors, so their filters never include one. */
export type ProductListFilters = Omit<ProductListQuery, "cursor">;

export const productKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "products"],
  lists: (scope: MerchantModeScope): QueryKey => [...productKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: ProductListQuery): QueryKey => [
    ...productKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...productKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: ProductListFilters): QueryKey => [
    ...productKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, productId: string): QueryKey => [
    ...productKeys.all(scope),
    "detail",
    productId,
  ],
};
