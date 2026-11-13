import type { BankAccountResponse, BankVerificationResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateBankAccountInput,
  createBankAccount,
  disableBankAccount,
  type StartBankVerificationInput,
  setDefaultBankAccount,
  startBankVerification,
} from "../../api/bank-accounts.js";
import type { MerchantModeScope, MerchantModeTarget, MerchantScope } from "../../lib/scope.js";
import {
  credentialFor,
  useApiContext,
  useMerchantModeScope,
  useMerchantScope,
} from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { bankAccountKeys, bankVerificationKeys } from "./keys.js";

export interface BankAccountTarget {
  readonly bankAccountId: string;
}

export interface NewBankVerification {
  readonly bankAccountId: string;
  readonly body: StartBankVerificationInput;
}

function storeBankAccount(
  queryClient: QueryClient,
  scope: MerchantScope,
  data: BankAccountResponse,
  options: { otherAccountsChanged: boolean },
) {
  queryClient.setQueryData(bankAccountKeys.detail(scope, data.bankAccount.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: bankAccountKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: bankAccountKeys.infiniteLists(scope) }),
    // A new default clears the flag on the previous default's cached detail.
    ...(options.otherAccountsChanged
      ? [queryClient.invalidateQueries({ queryKey: bankAccountKeys.details(scope) })]
      : []),
  ]);
}

/** The typed RIB stays in mutation state only while observed (`sensitive`). */
export function useCreateBankAccount(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, CreateBankAccountInput, BankAccountResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createBankAccount(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeBankAccount(queryClient, scope, data, {
        otherAccountsChanged: data.bankAccount.isDefault,
      }),
    sensitive: true,
  });
}

export function useSetDefaultBankAccount(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, BankAccountTarget, BankAccountResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      setDefaultBankAccount(
        context.client,
        credentialFor(context, scope),
        scope,
        input.bankAccountId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeBankAccount(queryClient, scope, data, { otherAccountsChanged: true }),
  });
}

export function useDisableBankAccount(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, BankAccountTarget, BankAccountResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      disableBankAccount(
        context.client,
        credentialFor(context, scope),
        scope,
        input.bankAccountId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeBankAccount(queryClient, scope, data, { otherAccountsChanged: false }),
  });
}

/**
 * Starts the partner's ownership check. The verification result is reported
 * by the partner; this client only reads it back.
 */
export function useStartBankVerification(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, NewBankVerification, BankVerificationResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      startBankVerification(
        context.client,
        credentialFor(context, scope),
        scope,
        input.bankAccountId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => {
      queryClient.setQueryData(
        bankVerificationKeys.detail(scope, input.bankAccountId, data.verification.id),
        data,
      );
      return Promise.all([
        queryClient.invalidateQueries({
          queryKey: bankVerificationKeys.lists(scope, input.bankAccountId),
        }),
        queryClient.invalidateQueries({
          queryKey: bankVerificationKeys.infiniteLists(scope, input.bankAccountId),
        }),
      ]);
    },
  });
}
