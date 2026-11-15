"use client";

import type { CustomerResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  anonymizeCustomer,
  type CreateCustomerInput,
  createCustomer,
  type UpdateCustomerInput,
  updateCustomer,
} from "../../api/customers";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { customerKeys } from "./keys";

export interface CustomerChange<TBody> {
  readonly customerId: string;
  readonly body: TBody;
}

export interface CustomerTarget {
  readonly customerId: string;
}

/**
 * Writes return the `Customer` projection while the detail query holds
 * `CustomerDetails`, so the detail is refetched rather than overwritten.
 */
function refreshCustomer(queryClient: QueryClient, scope: MerchantModeScope, customerId: string) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: customerKeys.detail(scope, customerId),
      exact: true,
    }),
    queryClient.invalidateQueries({ queryKey: customerKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: customerKeys.infiniteLists(scope) }),
  ]);
}

export function useCreateCustomer(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateCustomerInput, CustomerResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createCustomer(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => refreshCustomer(queryClient, scope, data.customer.id),
  });
}

export function useUpdateCustomer(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CustomerChange<UpdateCustomerInput>, CustomerResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateCustomer(
        context.client,
        credentialFor(context, scope),
        scope,
        input.customerId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) => refreshCustomer(queryClient, scope, input.customerId),
  });
}

export function useAnonymizeCustomer(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CustomerTarget, CustomerResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      anonymizeCustomer(
        context.client,
        credentialFor(context, scope),
        scope,
        input.customerId,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) => refreshCustomer(queryClient, scope, input.customerId),
  });
}
