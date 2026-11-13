import type { QueryKey } from "@tanstack/react-query";
import type { MerchantListQuery } from "../../api/merchants.js";
import { type MerchantScope, merchantKey, type SessionScope, sessionKey } from "../../lib/scope.js";

export type MerchantListFilters = Omit<MerchantListQuery, "cursor">;

export const merchantKeys = {
  /** Merchants the user belongs to: session-level, independent of any selected merchant. */
  lists: (scope: SessionScope): QueryKey => [...sessionKey(scope), "merchants", "list"],
  list: (scope: SessionScope, query: MerchantListQuery): QueryKey => [
    ...merchantKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: SessionScope): QueryKey => [...sessionKey(scope), "merchants", "infinite"],
  infinite: (scope: SessionScope, filters: MerchantListFilters): QueryKey => [
    ...merchantKeys.infiniteLists(scope),
    filters,
  ],
  detail: (scope: MerchantScope): QueryKey => [...merchantKey(scope), "profile"],
};
