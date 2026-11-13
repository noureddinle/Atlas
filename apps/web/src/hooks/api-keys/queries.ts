import { queryOptions } from "@tanstack/react-query";
import { type ApiKeyListQuery, getApiKey, listApiKeys } from "../../api/api-keys.js";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import {
  keepPreviousWithin,
  type MerchantModeScope,
  type MerchantModeTarget,
} from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
} from "../../lib/session-provider.js";
import { type ApiKeyListFilters, apiKeyKeys } from "./keys.js";

export function apiKeyListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: ApiKeyListQuery = {},
) {
  return queryOptions({
    queryKey: apiKeyKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listApiKeys(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(apiKeyKeys.lists(scope)),
  });
}

export function apiKeyInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: ApiKeyListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: apiKeyKeys.infinite(scope, filters),
    placeholderScope: apiKeyKeys.infiniteLists(scope),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listApiKeys(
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

export function apiKeyOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  apiKeyId: string,
) {
  return queryOptions({
    queryKey: apiKeyKeys.detail(scope, apiKeyId),
    queryFn: ({ signal }) =>
      getApiKey(context.client, credentialFor(context, scope), scope, apiKeyId, { signal }),
    ...freshness.configuration,
  });
}

export function useApiKeys(
  target: MerchantModeTarget | null | undefined,
  query: ApiKeyListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(scope, (s) => apiKeyListOptions(context, s, query), ["api-keys", "list"]);
}

export function useInfiniteApiKeys(
  target: MerchantModeTarget | null | undefined,
  filters: ApiKeyListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(scope, (s) => apiKeyInfiniteOptions(context, s, filters), [
    "api-keys",
    "infinite",
  ]);
}

export function useApiKey(
  target: MerchantModeTarget | null | undefined,
  apiKeyId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && apiKeyId ? { scope, apiKeyId } : null,
    (args) => apiKeyOptions(context, args.scope, args.apiKeyId),
    ["api-keys", "detail"],
  );
}
