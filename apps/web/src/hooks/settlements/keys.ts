import type { QueryKey } from "@tanstack/react-query";
import type { SettlementLineListQuery, SettlementListQuery } from "../../api/settlements.js";
import { type MerchantModeScope, merchantModeKey } from "../../lib/scope.js";

export type SettlementListFilters = Omit<SettlementListQuery, "cursor">;
export type SettlementLineListFilters = Omit<SettlementLineListQuery, "cursor">;

export const settlementKeys = {
  all: (scope: MerchantModeScope): QueryKey => [...merchantModeKey(scope), "settlements"],
  lists: (scope: MerchantModeScope): QueryKey => [...settlementKeys.all(scope), "list"],
  list: (scope: MerchantModeScope, query: SettlementListQuery): QueryKey => [
    ...settlementKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantModeScope): QueryKey => [...settlementKeys.all(scope), "infinite"],
  infinite: (scope: MerchantModeScope, filters: SettlementListFilters): QueryKey => [
    ...settlementKeys.infiniteLists(scope),
    filters,
  ],
  /** Detail root; the settlement's lines live beneath it. */
  detail: (scope: MerchantModeScope, settlementId: string): QueryKey => [
    ...settlementKeys.all(scope),
    "detail",
    settlementId,
  ],
  lineLists: (scope: MerchantModeScope, settlementId: string): QueryKey => [
    ...settlementKeys.detail(scope, settlementId),
    "lines",
    "list",
  ],
  lines: (
    scope: MerchantModeScope,
    settlementId: string,
    query: SettlementLineListQuery,
  ): QueryKey => [...settlementKeys.lineLists(scope, settlementId), query],
  lineInfiniteLists: (scope: MerchantModeScope, settlementId: string): QueryKey => [
    ...settlementKeys.detail(scope, settlementId),
    "lines",
    "infinite",
  ],
  linesInfinite: (
    scope: MerchantModeScope,
    settlementId: string,
    filters: SettlementLineListFilters,
  ): QueryKey => [...settlementKeys.lineInfiniteLists(scope, settlementId), filters],
};
