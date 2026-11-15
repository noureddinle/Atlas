"use client";

import type { TaxRateResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateTaxRateInput,
  createTaxRate,
  type UpdateTaxRateInput,
  updateTaxRate,
} from "../../api/tax-rates";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { taxRateKeys } from "./keys";

export interface TaxRateChange {
  readonly taxRateId: string;
  readonly body: UpdateTaxRateInput;
}

function storeTaxRate(queryClient: QueryClient, scope: MerchantModeScope, data: TaxRateResponse) {
  const queryKey = taxRateKeys.detail(scope, data.taxRate.id);
  // Cancel an older read before storing the confirmed write.
  void queryClient.cancelQueries({ queryKey, exact: true });
  queryClient.setQueryData(queryKey, data);

  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: taxRateKeys.lists(scope),
    }),
    queryClient.invalidateQueries({
      queryKey: taxRateKeys.infiniteLists(scope),
    }),
  ]);
}

export function useCreateTaxRate(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();

  return useSubmission<MerchantModeScope, CreateTaxRateInput, TaxRateResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createTaxRate(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => storeTaxRate(queryClient, scope, data),
  });
}

export function useUpdateTaxRate(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();

  return useSubmission<MerchantModeScope, TaxRateChange, TaxRateResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateTaxRate(
        context.client,
        credentialFor(context, scope),
        scope,
        input.taxRateId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeTaxRate(queryClient, scope, data),
  });
}
