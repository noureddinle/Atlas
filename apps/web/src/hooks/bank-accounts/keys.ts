import type { QueryKey } from "@tanstack/react-query";
import type { BankAccountListQuery, BankVerificationListQuery } from "../../api/bank-accounts.js";
import {
  type MerchantModeScope,
  type MerchantScope,
  merchantKey,
  merchantModeKey,
} from "../../lib/scope.js";

export type BankAccountListFilters = Omit<BankAccountListQuery, "cursor">;
export type BankVerificationListFilters = Omit<BankVerificationListQuery, "cursor">;

/** Bank accounts belong to the merchant, not to a test/live mode. */
export const bankAccountKeys = {
  all: (scope: MerchantScope): QueryKey => [...merchantKey(scope), "bank-accounts"],
  lists: (scope: MerchantScope): QueryKey => [...bankAccountKeys.all(scope), "list"],
  list: (scope: MerchantScope, query: BankAccountListQuery): QueryKey => [
    ...bankAccountKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: MerchantScope): QueryKey => [...bankAccountKeys.all(scope), "infinite"],
  infinite: (scope: MerchantScope, filters: BankAccountListFilters): QueryKey => [
    ...bankAccountKeys.infiniteLists(scope),
    filters,
  ],
  details: (scope: MerchantScope): QueryKey => [...bankAccountKeys.all(scope), "detail"],
  detail: (scope: MerchantScope, bankAccountId: string): QueryKey => [
    ...bankAccountKeys.details(scope),
    bankAccountId,
  ],
};

/** Partner bank checks run per mode, nested beneath one bank account. */
export const bankVerificationKeys = {
  account: (scope: MerchantModeScope, bankAccountId: string): QueryKey => [
    ...merchantModeKey(scope),
    "bank-accounts",
    bankAccountId,
    "verifications",
  ],
  lists: (scope: MerchantModeScope, bankAccountId: string): QueryKey => [
    ...bankVerificationKeys.account(scope, bankAccountId),
    "list",
  ],
  list: (
    scope: MerchantModeScope,
    bankAccountId: string,
    query: BankVerificationListQuery,
  ): QueryKey => [...bankVerificationKeys.lists(scope, bankAccountId), query],
  infiniteLists: (scope: MerchantModeScope, bankAccountId: string): QueryKey => [
    ...bankVerificationKeys.account(scope, bankAccountId),
    "infinite",
  ],
  infinite: (
    scope: MerchantModeScope,
    bankAccountId: string,
    filters: BankVerificationListFilters,
  ): QueryKey => [...bankVerificationKeys.infiniteLists(scope, bankAccountId), filters],
  detail: (scope: MerchantModeScope, bankAccountId: string, verificationId: string): QueryKey => [
    ...bankVerificationKeys.account(scope, bankAccountId),
    "detail",
    verificationId,
  ],
};
