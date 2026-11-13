import { queryOptions } from "@tanstack/react-query";
import {
  type BankAccountListQuery,
  type BankVerificationListQuery,
  getBankAccount,
  getBankVerification,
  listBankAccounts,
  listBankVerifications,
} from "../../api/bank-accounts.js";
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
  type BankAccountListFilters,
  type BankVerificationListFilters,
  bankAccountKeys,
  bankVerificationKeys,
} from "./keys.js";

export function bankAccountListOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  query: BankAccountListQuery = {},
) {
  return queryOptions({
    queryKey: bankAccountKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listBankAccounts(context.client, credentialFor(context, scope), scope, query, { signal }),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(bankAccountKeys.lists(scope)),
  });
}

export function bankAccountInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  filters: BankAccountListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: bankAccountKeys.infinite(scope, filters),
    placeholderScope: bankAccountKeys.infiniteLists(scope),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listBankAccounts(
        context.client,
        credentialFor(context, scope),
        scope,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function bankAccountOptions(
  context: ApiContextValue,
  scope: MerchantScope,
  bankAccountId: string,
) {
  return queryOptions({
    queryKey: bankAccountKeys.detail(scope, bankAccountId),
    queryFn: ({ signal }) =>
      getBankAccount(context.client, credentialFor(context, scope), scope, bankAccountId, {
        signal,
      }),
    ...freshness.configuration,
  });
}

export function bankVerificationListOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  bankAccountId: string,
  query: BankVerificationListQuery = {},
) {
  return queryOptions({
    queryKey: bankVerificationKeys.list(scope, bankAccountId, query),
    queryFn: ({ signal }) =>
      listBankVerifications(
        context.client,
        credentialFor(context, scope),
        scope,
        bankAccountId,
        query,
        { signal },
      ),
    ...freshness.configuration,
    placeholderData: keepPreviousWithin(bankVerificationKeys.lists(scope, bankAccountId)),
  });
}

export function bankVerificationInfiniteOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  bankAccountId: string,
  filters: BankVerificationListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: bankVerificationKeys.infinite(scope, bankAccountId, filters),
    placeholderScope: bankVerificationKeys.infiniteLists(scope, bankAccountId),
    staleTime: freshness.configuration.staleTime,
    fetchPage: (cursor, signal) =>
      listBankVerifications(
        context.client,
        credentialFor(context, scope),
        scope,
        bankAccountId,
        withCursor(filters, cursor),
        { signal },
      ),
  });
}

export function bankVerificationOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  bankAccountId: string,
  verificationId: string,
) {
  return queryOptions({
    queryKey: bankVerificationKeys.detail(scope, bankAccountId, verificationId),
    queryFn: ({ signal }) =>
      getBankVerification(
        context.client,
        credentialFor(context, scope),
        scope,
        bankAccountId,
        verificationId,
        { signal },
      ),
    ...freshness.configuration,
  });
}

export function useBankAccounts(
  merchantId: string | null | undefined,
  query: BankAccountListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(scope, (s) => bankAccountListOptions(context, s, query), [
    "bank-accounts",
    "list",
  ]);
}

export function useInfiniteBankAccounts(
  merchantId: string | null | undefined,
  filters: BankAccountListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedInfiniteQuery(scope, (s) => bankAccountInfiniteOptions(context, s, filters), [
    "bank-accounts",
    "infinite",
  ]);
}

export function useBankAccount(
  merchantId: string | null | undefined,
  bankAccountId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantScope(merchantId);
  return useScopedQuery(
    scope && bankAccountId ? { scope, bankAccountId } : null,
    (args) => bankAccountOptions(context, args.scope, args.bankAccountId),
    ["bank-accounts", "detail"],
  );
}

export function useBankVerifications(
  target: MerchantModeTarget | null | undefined,
  bankAccountId: string | null | undefined,
  query: BankVerificationListQuery = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && bankAccountId ? { scope, bankAccountId } : null,
    (args) => bankVerificationListOptions(context, args.scope, args.bankAccountId, query),
    ["bank-verifications", "list"],
  );
}

export function useInfiniteBankVerifications(
  target: MerchantModeTarget | null | undefined,
  bankAccountId: string | null | undefined,
  filters: BankVerificationListFilters = {},
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedInfiniteQuery(
    scope && bankAccountId ? { scope, bankAccountId } : null,
    (args) => bankVerificationInfiniteOptions(context, args.scope, args.bankAccountId, filters),
    ["bank-verifications", "infinite"],
  );
}

export function useBankVerification(
  target: MerchantModeTarget | null | undefined,
  bankAccountId: string | null | undefined,
  verificationId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && bankAccountId && verificationId ? { scope, bankAccountId, verificationId } : null,
    (args) => bankVerificationOptions(context, args.scope, args.bankAccountId, args.verificationId),
    ["bank-verifications", "detail"],
  );
}
