import type { SubscriptionResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateSubscriptionInput,
  cancelSubscription,
  createSubscription,
  type SetSubscriptionCancellationInput,
  setSubscriptionCancellation,
  type UpdateSubscriptionInput,
  updateSubscription,
} from "../../api/subscriptions.js";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope.js";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { invoiceKeys } from "../invoices/keys.js";
import { subscriptionKeys } from "./keys.js";

export interface SubscriptionChange<TBody> {
  readonly subscriptionId: string;
  readonly body: TBody;
}

export interface SubscriptionTarget {
  readonly subscriptionId: string;
}

/**
 * Writes return the same `{ subscription }` projection as the detail query,
 * so the server's answer is stored as-is. Billing state is never predicted.
 */
function storeSubscription(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  data: SubscriptionResponse,
  options: { affectsInvoices: boolean },
) {
  queryClient.setQueryData(subscriptionKeys.detail(scope, data.subscription.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: subscriptionKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: subscriptionKeys.infiniteLists(scope) }),
    // The service derives and adjusts the invoice schedule from subscription state.
    ...(options.affectsInvoices
      ? [
          queryClient.invalidateQueries({ queryKey: invoiceKeys.lists(scope) }),
          queryClient.invalidateQueries({ queryKey: invoiceKeys.infiniteLists(scope) }),
        ]
      : []),
  ]);
}

export function useCreateSubscription(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateSubscriptionInput, SubscriptionResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createSubscription(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeSubscription(queryClient, scope, data, { affectsInvoices: true }),
  });
}

export function useUpdateSubscription(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    SubscriptionChange<UpdateSubscriptionInput>,
    SubscriptionResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateSubscription(
        context.client,
        credentialFor(context, scope),
        scope,
        input.subscriptionId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeSubscription(queryClient, scope, data, { affectsInvoices: false }),
  });
}

export function useCancelSubscription(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, SubscriptionTarget, SubscriptionResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      cancelSubscription(
        context.client,
        credentialFor(context, scope),
        scope,
        input.subscriptionId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeSubscription(queryClient, scope, data, { affectsInvoices: true }),
  });
}

export function useSetSubscriptionCancellation(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    SubscriptionChange<SetSubscriptionCancellationInput>,
    SubscriptionResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      setSubscriptionCancellation(
        context.client,
        credentialFor(context, scope),
        scope,
        input.subscriptionId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) =>
      storeSubscription(queryClient, scope, data, { affectsInvoices: true }),
  });
}
