import type { QueryKey } from "@tanstack/react-query";
import type { SubscriptionListQuery } from "../../api/subscriptions.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type SubscriptionListFilters = Omit<SubscriptionListQuery, "cursor">;

export const subscriptionKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "subscriptions"],
  lists: (scope: MerchantModeScope): QueryKey => [...subscriptionKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: SubscriptionListQuery): QueryKey => [
    ...subscriptionKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [
    ...subscriptionKeys.all(scope),
    "infinite",
  ],
  infinite: (scope: MerchantModeScope, filters: SubscriptionListFilters): QueryKey => [
    ...subscriptionKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantModeScope, subscriptionId: string): QueryKey => [
    ...subscriptionKeys.all(scope),
    "detail",
    subscriptionId,
  ],
};
