import { queryOptions } from "@tanstack/react-query";
import { type AuditLogListQuery, listAuditLogs } from "../../api/audit-logs.js";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import { keepPreviousWithin, type MerchantScope } from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantScope,
} from "../../lib/session-provider.js";
import { type AuditLogListFilters, auditLogKeys } from "./keys.js";

export function auditLogListOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  query: AuditLogListQuery = {},
) {
  return queryOptions({
    queryKey: auditLogKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listAuditLogs(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.records,
    placeholderData: keepPreviousWithin(auditLogKeys.lists(scope)),
  });
}

export function auditLogInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  filters: AuditLogListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: auditLogKeys.infinite(scope, filters),
    placeholderScope: auditLogKeys.infiniteLists(scope),
    staleTime: freshness.records.staleTime,
    fetchPage: (cursor, signal) =>
      listAuditLogs(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        {
          signal,
        },
      ),
  });
}

export function useAuditLogs(merchantId: string | null | undefined, query: AuditLogListQuery = {}) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(scope, (s) => auditLogListOptions(context, s, query), [
    "audit-logs",
    "list",
  ]);
}

export function useInfiniteAuditLogs(
  merchantId: string | null | undefined,
  filters: AuditLogListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedInfiniteQuery(scope, (s) => auditLogInfiniteOptions(context, s, filters), [
    "audit-logs",
    "infinite",
  ]);
}
