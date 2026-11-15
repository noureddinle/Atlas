"use client";

import type { PaymentResponse } from "@software/contract";
import { useQueryClient } from "@tanstack/react-query";
import { type CreatePaymentInput, createPayment } from "../../api/payments";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { paymentKeys } from "./keys";

/**
 * Creates a payment request. Nothing is written before the server answers;
 * the cached payment carries the server's status, not an assumed outcome.
 */
export function useCreatePayment(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreatePaymentInput, PaymentResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createPayment(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => {
      queryClient.setQueryData(paymentKeys.detail(scope, data.payment.id), data);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: paymentKeys.lists(scope) }),
        queryClient.invalidateQueries({ queryKey: paymentKeys.infiniteLists(scope) }),
      ]);
    },
  });
}
