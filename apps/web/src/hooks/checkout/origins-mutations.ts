"use client";

import type { CheckoutOriginResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateCheckoutOriginInput,
  createCheckoutOrigin,
  type UpdateCheckoutOriginInput,
  updateCheckoutOrigin,
} from "../../api/checkout";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { checkoutOriginKeys } from "./origins-keys";

export interface CheckoutOriginChange<TBody> {
  readonly checkoutOriginId: string;
  readonly body: TBody;
}

function storeCheckoutOrigin(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  data: CheckoutOriginResponse,
) {
  queryClient.setQueryData(checkoutOriginKeys.detail(scope, data.checkoutOrigin.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: checkoutOriginKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: checkoutOriginKeys.infiniteLists(scope) }),
  ]);
}

export function useCreateCheckoutOrigin(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateCheckoutOriginInput, CheckoutOriginResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createCheckoutOrigin(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeCheckoutOrigin(queryClient, scope, data),
  });
}

export function useUpdateCheckoutOrigin(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    CheckoutOriginChange<UpdateCheckoutOriginInput>,
    CheckoutOriginResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateCheckoutOrigin(
        context.client,
        credentialFor(context, scope),
        scope,
        input.checkoutOriginId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeCheckoutOrigin(queryClient, scope, data),
  });
}
