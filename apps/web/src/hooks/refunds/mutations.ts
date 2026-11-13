import type { RefundResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { cancelRefund, type RequestRefundInput, requestRefund } from "../../api/refunds.js";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope.js";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { paymentKeys } from "../payments/keys.js";
import { walletKeys } from "../wallets/keys.js";
import { refundKeys } from "./keys.js";

export interface RefundTarget {
  readonly refundId: string;
}

/**
 * Stores the server's refund and revalidates what it can affect: the refunded
 * payment (status and events), payment lists and wallet balances.
 */
function storeRefund(queryClient: QueryClient, scope: MerchantModeScope, data: RefundResponse) {
  queryClient.setQueryData(refundKeys.detail(scope, data.refund.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: refundKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: refundKeys.infiniteLists(scope) }),
    queryClient.invalidateQueries({ queryKey: paymentKeys.detail(scope, data.refund.paymentId) }),
    queryClient.invalidateQueries({ queryKey: paymentKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: paymentKeys.infiniteLists(scope) }),
    queryClient.invalidateQueries({ queryKey: walletKeys.all(scope) }),
  ]);
}

/** A user-confirmed refund request. The result is pending until the partner settles it. */
export function useRequestRefund(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, RequestRefundInput, RefundResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      requestRefund(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => storeRefund(queryClient, scope, data),
  });
}

export function useCancelRefund(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, RefundTarget, RefundResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      cancelRefund(
        context.client,
        credentialFor(context, scope),
        scope,
        input.refundId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storeRefund(queryClient, scope, data),
  });
}
