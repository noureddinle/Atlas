import { queryOptions } from "@tanstack/react-query";
import {
  type AccountListQuery,
  type AccountVerificationListQuery,
  getAccount,
  getAccountVerification,
  listAccounts,
  listAccountVerifications,
} from "../../api/accounts.js";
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
  type MerchantScope,
} from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
  useMerchantScope,
} from "../../lib/session-provider.js";
import {
  type AccountListFilters,
  type AccountVerificationListFilters,
  accountKeys,
  accountVerificationKeys,
} from "./keys.js";

export function accountListOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  query: AccountListQuery = {},
) {
  return queryOptions({
    queryKey: accountKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listAccounts(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(accountKeys.lists(scope)),
  });
}

export function accountInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  filters: AccountListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: accountKeys.infinite(scope, filters),
    placeholderScope: accountKeys.infiniteLists(scope),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listAccounts(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function accountOptions(context: ApiContextValue, scope: MerchantScope, accountId: string) {
  return queryOptions({
    queryKey: accountKeys.detail(scope, accountId),
    queryFn: ({ signal }) =>
      getAccount(context.client, credentialFor(context, scope), scope, accountId, {
        signal,
      }),
    ...freshness.configuration,
  });
}

export function accountVerificationListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  accountId: string,
  query: AccountVerificationListQuery = {},
) {
  return queryOptions({
    queryKey: accountVerificationKeys.list(scope, accountId, query),
    queryFn: ({ signal }) =>
      listAccountVerifications(
        context.client,
        credentialFor(context, scope),
        scope,
        accountId,
        query,
        { signal },
      ),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(accountVerificationKeys.lists(scope, accountId)),
  });
}

export function accountVerificationInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  accountId: string,
  filters: AccountVerificationListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: accountVerificationKeys.infinite(scope, accountId, filters),
    placeholderScope: accountVerificationKeys.infiniteLists(scope, accountId),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listAccountVerifications(
        context.client,
        credentialFor(context, scope),
        scope,
        accountId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function accountVerificationOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  accountId: string,
  verificationId: string,
) {
  return queryOptions({
    queryKey: accountVerificationKeys.detail(scope, accountId, verificationId),
    queryFn: ({ signal }) =>
      getAccountVerification(
        context.client,
        credentialFor(context, scope),
        scope,
        accountId,
        verificationId,
        { signal },
      ),
    ...freshness.configuration,
  });
}

export function useAccounts(merchantId: string | null | undefined, query: AccountListQuery = {}) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(scope, (s) => accountListOptions(context, s, query), ["accounts", "list"]);
}

export function useInfiniteAccounts(
  merchantId: string | null | undefined,
  filters: AccountListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedInfiniteQuery(scope, (s) => accountInfiniteOptions(context, s, filters), [
    "accounts",
    "infinite",
  ]);
}

export function useAccount(
  merchantId: string | null | undefined,
  accountId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(
    scope && accountId ? { scope, accountId } : null,
    (args) => accountOptions(context, args.scope, args.accountId),
    ["accounts", "detail"],
  );
}

export function useAccountVerifications(
  target: MerchantModeTarget | null | undefined,
  accountId: string | null | undefined,
  query: AccountVerificationListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && accountId ? { scope, accountId } : null,
    (args) => accountVerificationListOptions(context, args.scope, args.accountId, query),
    ["account-verifications", "list"],
  );
}

export function useInfiniteAccountVerifications(
  target: MerchantModeTarget | null | undefined,
  accountId: string | null | undefined,
  filters: AccountVerificationListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && accountId ? { scope, accountId } : null,
    (args) => accountVerificationInfiniteOptions(context, args.scope, args.accountId, filters),
    ["account-verifications", "infinite"],
  );
}

export function useAccountVerification(
  target: MerchantModeTarget | null | undefined,
  accountId: string | null | undefined,
  verificationId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && accountId && verificationId ? { scope, accountId, verificationId } : null,
    (args) => accountVerificationOptions(context, args.scope, args.accountId, args.verificationId),
    ["account-verifications", "detail"],
  );
}
