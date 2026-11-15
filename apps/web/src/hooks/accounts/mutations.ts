"use client";

import type { AccountResponse, AccountVerificationResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateAccountInput,
  createAccount,
  disableAccount,
  type StartAccountVerificationInput,
  setDefaultAccount,
  startAccountVerification,
} from "../../api/accounts";
import type { MerchantModeScope, MerchantModeTarget, MerchantScope } from "../../lib/scope";
import {
  credentialFor,
  useApiContext,
  useMerchantModeScope,
  useMerchantScope,
} from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { accountKeys, accountVerificationKeys } from "./keys";

export interface AccountTarget {
  readonly accountId: string;
}

export interface NewAccountVerification {
  readonly accountId: string;
  readonly body: StartAccountVerificationInput;
}

function storeAccount(
  queryClient: QueryClient,
  scope: MerchantScope,
  data: AccountResponse,
  options: { otherAccountsChanged: boolean },
) {
  queryClient.setQueryData(accountKeys.detail(scope, data.account.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: accountKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: accountKeys.infiniteLists(scope) }),
    // A new default clears the flag on the previous default's cached detail.
    ...(options.otherAccountsChanged
      ? [queryClient.invalidateQueries({ queryKey: accountKeys.details(scope) })]
      : []),
  ]);
}

/** The typed RIB stays in mutation state only while observed (`sensitive`). */
export function useCreateAccount(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, CreateAccountInput, AccountResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createAccount(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) =>
      storeAccount(queryClient, scope, data, {
        otherAccountsChanged: data.account.isDefault,
      }),
    sensitive: true,
  });
}

export function useSetDefaultAccount(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, AccountTarget, AccountResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      setDefaultAccount(
        context.client,
        credentialFor(context, scope),
        scope,
        input.accountId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeAccount(queryClient, scope, data, { otherAccountsChanged: true }),
  });
}

export function useDisableAccount(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, AccountTarget, AccountResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      disableAccount(
        context.client,
        credentialFor(context, scope),
        scope,
        input.accountId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeAccount(queryClient, scope, data, { otherAccountsChanged: false }),
  });
}

/**
 * Starts the partner's ownership check. The verification result is reported
 * by the partner; this client only reads it back.
 */
export function useStartAccountVerification(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, NewAccountVerification, AccountVerificationResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      startAccountVerification(
        context.client,
        credentialFor(context, scope),
        scope,
        input.accountId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => {
      queryClient.setQueryData(
        accountVerificationKeys.detail(scope, input.accountId, data.verification.id),
        data,
      );
      return Promise.all([
        queryClient.invalidateQueries({
          queryKey: accountVerificationKeys.lists(scope, input.accountId),
        }),
        queryClient.invalidateQueries({
          queryKey: accountVerificationKeys.infiniteLists(scope, input.accountId),
        }),
      ]);
    },
  });
}
