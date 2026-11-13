import type { QueryKey } from "@tanstack/react-query";
import type { TaxRateListQuery } from "../../api/tax-rates.js";
import {
  type MerchantModeScope,
  merchantModeKey,
} from "../../lib/scope.js";

export type TaxRateListFilters = Omit<TaxRateListQuery, "cursor">;

export const taxRateKeys = {
  all: (scope: MerchantModeScope): QueryKey => [
    ...merchantModeKey(scope),
    "tax-rates",
  ],

  lists: (scope: MerchantModeScope): QueryKey => [
    ...taxRateKeys.all(scope),
    "list",
  ],

  list: (
    scope: MerchantModeScope,
    query: TaxRateListQuery,
  ): QueryKey => [
    ...taxRateKeys.lists(scope),
    query,
  ],

  infiniteLists: (scope: MerchantModeScope): QueryKey => [
    ...taxRateKeys.all(scope),
    "infinite",
  ],

  infinite: (
    scope: MerchantModeScope,
    filters: TaxRateListFilters,
  ): QueryKey => [
    ...taxRateKeys.infiniteLists(scope),
    filters,
  ],

  detail: (
    scope: MerchantModeScope,
    taxRateId: string,
  ): QueryKey => [
    ...taxRateKeys.all(scope),
    "detail",
    taxRateId,
  ],
};