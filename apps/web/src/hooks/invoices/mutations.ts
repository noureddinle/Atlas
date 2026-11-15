"use client";

import type { InvoiceResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type CreateInvoiceInput,
  createInvoice,
  finalizeInvoice,
  markInvoiceUncollectible,
  type ReplaceInvoiceItemsInput,
  replaceInvoiceItems,
  type UpdateInvoiceInput,
  type UpdateInvoiceMetadataInput,
  updateInvoice,
  updateInvoiceMetadata,
  voidInvoice,
} from "../../api/invoices";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { invoiceKeys } from "./keys";

export interface InvoiceChange<TBody> {
  readonly invoiceId: string;
  readonly body: TBody;
}

export interface InvoiceTarget {
  readonly invoiceId: string;
}

function refreshInvoiceLists(queryClient: QueryClient, scope: MerchantModeScope) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: invoiceKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: invoiceKeys.infiniteLists(scope) }),
  ]);
}

/**
 * Writes return the default `Invoice` projection, without the billing
 * snapshot held by the detail query, so details are refetched rather than
 * overwritten. Status transitions are server-authoritative: nothing is
 * changed in the cache until the server has answered.
 */
function refreshInvoice(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  invoiceId: string,
  options: { includeSubresources: boolean },
) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: invoiceKeys.detail(scope, invoiceId),
      exact: !options.includeSubresources,
    }),
    refreshInvoiceLists(queryClient, scope),
  ]);
}

function useInvoiceTransition(
  target: MerchantModeTarget | null | undefined,
  transition: typeof finalizeInvoice,
) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, InvoiceTarget, InvoiceResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      transition(
        context.client,
        credentialFor(context, scope),
        scope,
        input.invoiceId,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) =>
      refreshInvoice(queryClient, scope, input.invoiceId, { includeSubresources: true }),
  });
}

export function useCreateInvoice(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateInvoiceInput, InvoiceResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createInvoice(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (_data, { scope }) => refreshInvoiceLists(queryClient, scope),
  });
}

/** Draft edits can change discount and tax, so the balance is refetched as well. */
export function useUpdateInvoice(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, InvoiceChange<UpdateInvoiceInput>, InvoiceResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateInvoice(
        context.client,
        credentialFor(context, scope),
        scope,
        input.invoiceId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) =>
      refreshInvoice(queryClient, scope, input.invoiceId, { includeSubresources: true }),
  });
}

export function useUpdateInvoiceMetadata(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<
    MerchantModeScope,
    InvoiceChange<UpdateInvoiceMetadataInput>,
    InvoiceResponse
  >({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateInvoiceMetadata(
        context.client,
        credentialFor(context, scope),
        scope,
        input.invoiceId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) =>
      refreshInvoice(queryClient, scope, input.invoiceId, { includeSubresources: false }),
  });
}

export function useReplaceInvoiceItems(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, InvoiceChange<ReplaceInvoiceItemsInput>, InvoiceResponse>(
    {
      scope: useMerchantModeScope(target),
      mutationFn: ({ scope, input, idempotencyKey }) =>
        replaceInvoiceItems(
          context.client,
          credentialFor(context, scope),
          scope,
          input.invoiceId,
          input.body,
          idempotencyKey,
        ),
      onSuccess: (_data, { scope, input }) =>
        refreshInvoice(queryClient, scope, input.invoiceId, { includeSubresources: true }),
    },
  );
}

export function useFinalizeInvoice(target: MerchantModeTarget | null | undefined) {
  return useInvoiceTransition(target, finalizeInvoice);
}

export function useVoidInvoice(target: MerchantModeTarget | null | undefined) {
  return useInvoiceTransition(target, voidInvoice);
}

export function useMarkInvoiceUncollectible(target: MerchantModeTarget | null | undefined) {
  return useInvoiceTransition(target, markInvoiceUncollectible);
}
