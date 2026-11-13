import type { QueryKey } from "@tanstack/react-query";
import type { MembershipListQuery } from "../../api/memberships.js";
import { type MerchantScope, merchantKey } from "../../lib/scope.js";

export type MembershipListFilters = Omit<MembershipListQuery, "cursor">;

/** Memberships are merchant-level: they do not vary by test/live mode. */
export const membershipKeys = {
  all: (scope: MerchantScope): QueryKey => [...merchantKey(scope), "members"],
  lists: (scope: MerchantScope): QueryKey => [...membershipKeys.all(scope), "list"],
  list: (scope: MerchantScope, query: MembershipListQuery): QueryKey => [
    ...membershipKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantScope): QueryKey => [...membershipKeys.all(scope), "infinite"],
  infinite: (scope: MerchantScope, filters: MembershipListFilters): QueryKey => [
    ...membershipKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantScope, userId: string): QueryKey => [
    ...membershipKeys.all(scope),
    "detail",
    userId,
  ],
};
