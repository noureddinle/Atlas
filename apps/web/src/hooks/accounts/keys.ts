import type { QueryKey } from "@tanstack/react-query";
import type { AccountListQuery, AccountVerificationListQuery } from "../../api/accounts.js";
import {
  type MerchantModeScope,
  type MerchantScope,
  merchantKey,
  merchantModeKey,
} from "../../lib/scope.js";

export type AccountListFilters = Omit<AccountListQuery, "cursor">;
export type AccountVerificationListFilters = Omit<AccountVerificationListQuery, "cursor">;

/** Bank accounts belong to the merchant, not to a test/live mode. */
export const accountKeys = {
  all: (scope: MerchantScope): QueryKey => [...merchantKey(scope), "accounts"],
  lists: (scope: MerchantScope): QueryKey => [...accountKeys.all(scope), "list"],
  list: (scope: MerchantScope, query: AccountListQuery): QueryKey => [
    ...accountKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantScope): QueryKey => [...accountKeys.all(scope), "infinite"],
  infinite: (scope: MerchantScope, filters: AccountListFilters): QueryKey => [
    ...accountKeys.infiniteLists(scope),
    filters,
  ],
  details: (scope: MerchantScope): QueryKey => [...accountKeys.all(scope), "detail"],
  detail: (scope: MerchantScope, accountId: string): QueryKey => [
    ...accountKeys.details(scope),
    accountId,
  ],
};

/** Partner bank checks run per mode, nested beneath one bank account. */
export const accountVerificationKeys = {
  account: (scope: MerchantModeScope, accountId: string): QueryKey => [
    ...merchantModeKey(scope),
    "accounts",
    accountId,
    "verifications",
  ],
  lists: (scope: MerchantModeScope, accountId: string): QueryKey => [
    ...accountVerificationKeys.account(scope, accountId),
    "list",
  ],
  list: (
    scope: MerchantModeScope,
    accountId: string,
    query: AccountVerificationListQuery,
  ): QueryKey => [...accountVerificationKeys.lists(scope, accountId), query],
  infiniteLists: (scope: MerchantModeScope, accountId: string): QueryKey => [
    ...accountVerificationKeys.account(scope, accountId),
    "infinite",
  ],
  infinite: (
    scope: MerchantModeScope,
    accountId: string,
    filters: AccountVerificationListFilters,
  ): QueryKey => [...accountVerificationKeys.infiniteLists(scope, accountId), filters],
  detail: (scope: MerchantModeScope, accountId: string, verificationId: string): QueryKey => [
    ...accountVerificationKeys.account(scope, accountId),
    "detail",
    verificationId,
  ],
};
