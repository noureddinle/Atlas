import type {
  CheckoutSessionResponse,
  CreateCheckoutSessionResponse,
  PayCheckoutResponse,
} from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  type CreateCheckoutSessionInput,
  createCheckoutSession,
  expireCheckoutSession,
  type PayCheckoutInput,
  payCheckout,
} from "../../api/checkout.js";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope.js";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { checkoutSessionKeys, publicCheckoutKeys } from "./keys.js";

export interface CheckoutSessionRef {
  readonly checkoutSessionId: string;
}

/** Public submissions are scoped to the checkout capability, not to a session. */
export interface PublicCheckoutScope {
  readonly checkoutToken: string;
}

/** Caches only the `{ checkoutSession }` projection, which matches the detail read exactly. */
function storeCheckoutSession(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  data: CheckoutSessionResponse,
) {
  queryClient.setQueryData(checkoutSessionKeys.detail(scope, data.checkoutSession.id), {
    checkoutSession: data.checkoutSession,
  });
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: checkoutSessionKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: checkoutSessionKeys.infiniteLists(scope) }),
  ]);
}

/** The returned capability `url` is for one-time hand-off; it never enters the query cache. */
export function useCreateCheckoutSession(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    CreateCheckoutSessionInput,
    CreateCheckoutSessionResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createCheckoutSession(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: ({ checkoutSession }, { scope }) =>
      storeCheckoutSession(queryClient, scope, { checkoutSession }),
    sensitive: true,
  });
}

export function useExpireCheckoutSession(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CheckoutSessionRef, CheckoutSessionResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      expireCheckoutSession(
        context.client,
        credentialFor(context, scope),
        scope,
        input.checkoutSessionId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeCheckoutSession(queryClient, scope, data),
  });
}

/**
 * Public: starts payment and returns the hosted-page redirect for the caller
 * to follow. The redirect is not a payment outcome; the public checkout is
 * refetched instead of being marked paid.
 */
export function usePayCheckout(checkoutToken: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  const scope = useMemo(() => (checkoutToken ? { checkoutToken } : null), [checkoutToken]);
  return useSubmission<PublicCheckoutScope, PayCheckoutInput, PayCheckoutResponse>({
    scope,
    mutationFn: ({ scope, input, idempotencyKey }) =>
      payCheckout(context.client, scope.checkoutToken, input, idempotencyKey),
    onSuccess: (_data, { scope }) =>
      queryClient.invalidateQueries({ queryKey: publicCheckoutKeys.detail(scope.checkoutToken) }),
    sensitive: true,
  });
}
