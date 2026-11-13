import type { QueryKey } from "@tanstack/react-query";
import type { ApiKeyListQuery } from "../../api/api-keys.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type ApiKeyListFilters = Omit<ApiKeyListQuery, "cursor">;

/** API-key records only; secrets are never cached under any key. */
export const apiKeyKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "api-keys"],
  lists: (scope: MerchantModeScope): QueryKey => [...apiKeyKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: ApiKeyListQuery): QueryKey => [
    ...apiKeyKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...apiKeyKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: ApiKeyListFilters): QueryKey => [
    ...apiKeyKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, apiKeyId: string): QueryKey => [
    ...apiKeyKeys.all(scope),
    "detail",
    apiKeyId,
  ],
};
