import type { QueryKey } from "@tanstack/react-query";
import type { AuditLogListQuery } from "../../api/audit-logs.js";
import { type MerchantScope, merchantKey } from "../../lib/scope.js";

export type AuditLogListFilters = Omit<AuditLogListQuery, "cursor">;

/** Merchant-level: audit records are not partitioned by test/live mode. */
export const auditLogKeys = {
  all: (scope: MerchantScope): QueryKey => [...merchantKey(scope), "audit-logs"],
  lists: (scope: MerchantScope): QueryKey => [...auditLogKeys.all(scope), "list"],
  list: (scope: MerchantScope, query: AuditLogListQuery): QueryKey => [
    ...auditLogKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantScope): QueryKey => [...auditLogKeys.all(scope), "infinite"],
  infinite: (scope: MerchantScope, filters: AuditLogListFilters): QueryKey => [
    ...auditLogKeys.infiniteLists(scope),
    filters,
  ],
};
