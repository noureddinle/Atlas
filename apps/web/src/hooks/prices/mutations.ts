"use client";

import type { PriceResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type ChangePriceStatusInput,
  type CreatePriceInput,
  changePriceStatus,
  createPrice,
  type UpdatePriceInput,
  updatePrice,
} from "../../api/prices";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { priceKeys } from "./keys";

export interface NewPrice<TBody> {
  readonly productId: string;
  readonly body: TBody;
}

export interface PriceChange<TBody> extends NewPrice<TBody> {
  readonly priceId: string;
}

function storePrice(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  productId: string,
  data: PriceResponse,
) {
  queryClient.setQueryData(priceKeys.detail(scope, productId, data.price.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: priceKeys.lists(scope, productId) }),
    queryClient.invalidateQueries({ queryKey: priceKeys.infiniteLists(scope, productId) }),
  ]);
}

export function useCreatePrice(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, NewPrice<CreatePriceInput>, PriceResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createPrice(
        context.client,
        credentialFor(context, scope),
        scope,
        input.productId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => storePrice(queryClient, scope, input.productId, data),
  });
}

export function useUpdatePrice(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, PriceChange<UpdatePriceInput>, PriceResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updatePrice(
        context.client,
        credentialFor(context, scope),
        scope,
        input.productId,
        input.priceId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => storePrice(queryClient, scope, input.productId, data),
  });
}

export function useChangePriceStatus(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, PriceChange<ChangePriceStatusInput>, PriceResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      changePriceStatus(
        context.client,
        credentialFor(context, scope),
        scope,
        input.productId,
        input.priceId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => storePrice(queryClient, scope, input.productId, data),
  });
}
