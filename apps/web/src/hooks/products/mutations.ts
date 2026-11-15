"use client";

import type { ProductResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type ChangeProductStatusInput,
  type CreateProductInput,
  changeProductStatus,
  createProduct,
  type UpdateProductInput,
  updateProduct,
} from "../../api/products";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { productKeys } from "./keys";

export interface ProductChange<TBody> {
  readonly productId: string;
  readonly body: TBody;
}

function storeProduct(queryClient: QueryClient, scope: MerchantModeScope, data: ProductResponse) {
  queryClient.setQueryData(productKeys.detail(scope, data.product.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: productKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: productKeys.infiniteLists(scope) }),
  ]);
}

export function useCreateProduct(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateProductInput, ProductResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createProduct(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => storeProduct(queryClient, scope, data),
  });
}

export function useUpdateProduct(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, ProductChange<UpdateProductInput>, ProductResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateProduct(
        context.client,
        credentialFor(context, scope),
        scope,
        input.productId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeProduct(queryClient, scope, data),
  });
}

export function useChangeProductStatus(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, ProductChange<ChangeProductStatusInput>, ProductResponse>(
    {
      scope: useMerchantModeScope(target),
      mutationFn: ({ scope, input, idempotencyKey }) =>
        changeProductStatus(
          context.client,
          credentialFor(context, scope),
          scope,
          input.productId,
          input.body,
          idempotencyKey,
        ),
      onSuccess: (data, { scope }) => storeProduct(queryClient, scope, data),
    },
  );
}
