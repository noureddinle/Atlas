"use client";

import type { OpenPaymentLinkResponse, PaymentLinkResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  type CreatePaymentLinkInput,
  createPaymentLink,
  type OpenPaymentLinkInput,
  openPaymentLinkCheckout,
  type UpdatePaymentLinkInput,
  updatePaymentLink,
} from "../../api/payment-links";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { paymentLinkKeys, publicPaymentLinkKeys } from "./keys";

export interface PaymentLinkChange<TBody> {
  readonly paymentLinkId: string;
  readonly body: TBody;
}

/** Public submissions are scoped to the link, not to a session. */
export interface PublicPaymentLinkScope {
  readonly slug: string;
}

function storePaymentLink(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  data: PaymentLinkResponse,
) {
  queryClient.setQueryData(paymentLinkKeys.detail(scope, data.paymentLink.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: paymentLinkKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: paymentLinkKeys.infiniteLists(scope) }),
    // The public projection of the same link (slug) may also have changed.
    queryClient.invalidateQueries({ queryKey: publicPaymentLinkKeys.all() }),
  ]);
}

export function useCreatePaymentLink(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreatePaymentLinkInput, PaymentLinkResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createPaymentLink(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storePaymentLink(queryClient, scope, data),
  });
}

export function useUpdatePaymentLink(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    PaymentLinkChange<UpdatePaymentLinkInput>,
    PaymentLinkResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updatePaymentLink(
        context.client,
        credentialFor(context, scope),
        scope,
        input.paymentLinkId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storePaymentLink(queryClient, scope, data),
  });
}

/**
 * Public: opens a checkout for the link. The returned `url` is a one-time
 * capability; navigation to it stays with the caller and nothing is cached.
 */
export function useOpenPaymentLinkCheckout(slug: string | null | undefined) {
  const context = useApiContext();
  const scope = useMemo(() => (slug ? { slug } : null), [slug]);
  return useSubmission<PublicPaymentLinkScope, OpenPaymentLinkInput, OpenPaymentLinkResponse>({
    scope,
    mutationFn: ({ scope, input, idempotencyKey }) =>
      openPaymentLinkCheckout(context.client, scope.slug, input, idempotencyKey),
    sensitive: true,
  });
}
