import { queryOptions } from "@tanstack/react-query";
import {
  getTaxRate,
  listTaxRates,
  type TaxRateListQuery,
} from "../../api/tax-rates.js";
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
import { type TaxRateListFilters, taxRateKeys } from "./keys.js";

export function taxRateListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  query: TaxRateListQuery = {},
) {
  return queryOptions({
    queryKey: taxRateKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listTaxRates(
        context.client,
        credentialFor(context, scope),
        scope,
        query,
        { signal },
      ),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(taxRateKeys.lists(scope)),
  });
}

export function taxRateInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  filters: TaxRateListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: taxRateKeys.infinite(scope, filters),
    placeholderScope: taxRateKeys.infiniteLists(scope),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listTaxRates(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function taxRateOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  taxRateId: string,
) {
  return queryOptions({
    queryKey: taxRateKeys.detail(scope, taxRateId),
    queryFn: ({ signal }) =>
      getTaxRate(
        context.client,
        credentialFor(context, scope),
        scope,
        taxRateId,
        { signal },
      ),
    ...freshness.configuration,
  });
}

export function useTaxRates(
  target: MerchantModeTarget | null | undefined,
  query: TaxRateListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);

  return useScopedQuery(
    scope,
    (s) => taxRateListOptions(context, s, query),
    ["tax-rates", "list"],
  );
}

export function useInfiniteTaxRates(
  target: MerchantModeTarget | null | undefined,
  filters: TaxRateListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);

  return useScopedInfiniteQuery(
    scope,
    (s) => taxRateInfiniteOptions(context, s, filters),
    ["tax-rates", "infinite"],
  );
}

export function useTaxRate(
  target: MerchantModeTarget | null | undefined,
  taxRateId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);

  return useScopedQuery(
    scope && taxRateId ? { scope, taxRateId } : null,
    (args) => taxRateOptions(context, args.scope, args.taxRateId),
    ["tax-rates", "detail"],
  );
}