import type { MerchantResponse, MerchantTaxSettingsResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateMerchantInput,
  createMerchant,
  type UpdateMerchantDraftInput,
  type UpdateMerchantProfileInput,
  type UpdateMerchantTaxSettingsInput,
  updateMerchantDraft,
  updateMerchantProfile,
  updateMerchantTaxSettings,
} from "../../api/merchants.js";
import type {
  MerchantModeScope,
  MerchantModeTarget,
  MerchantScope,
  SessionScope,
} from "../../lib/scope.js";
import {
  credentialFor,
  useApiContext,
  useMerchantModeScope,
  useMerchantScope,
  useSessionScope,
} from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { merchantKeys } from "./keys.js";

function storeMerchant(queryClient: QueryClient, scope: SessionScope, data: MerchantResponse) {
  queryClient.setQueryData(
    merchantKeys.detail({ sessionId: scope.sessionId, merchantId: data.merchant.id }),
    data,
  );
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: merchantKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: merchantKeys.infiniteLists(scope) }),
  ]);
}

export function useCreateMerchant() {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<SessionScope, CreateMerchantInput, MerchantResponse>({
    scope: useSessionScope(),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createMerchant(context.client, credentialFor(context, scope), input, idempotencyKey),
    onSuccess: (data, { scope }) => storeMerchant(queryClient, scope, data),
  });
}

export function useUpdateMerchantProfile(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, UpdateMerchantProfileInput, MerchantResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateMerchantProfile(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeMerchant(queryClient, scope, data),
  });
}

/** Legal identity fields, editable while the merchant is a draft. */
export function useUpdateMerchantDraft(merchantId: string | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantScope, UpdateMerchantDraftInput, MerchantResponse>({
    scope: useMerchantScope(merchantId),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateMerchantDraft(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeMerchant(queryClient, scope, data),
  });
}

export function useUpdateMerchantTaxSettings(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();

  return useSubmission<
    MerchantModeScope,
    UpdateMerchantTaxSettingsInput,
    MerchantTaxSettingsResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateMerchantTaxSettings(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => {
      const queryKey = merchantKeys.taxSettings(scope);
      // Cancel an older read before storing the confirmed write.
      void queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData(queryKey, data);
    },
  });
}
