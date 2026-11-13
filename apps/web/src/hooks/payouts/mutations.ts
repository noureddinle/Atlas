import type { PayoutResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { cancelPayout, type RequestPayoutInput, requestPayout } from "../../api/payouts.js";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope.js";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { ledgerKeys } from "../ledger/keys.js";
import { walletKeys } from "../wallets/keys.js";
import { payoutKeys } from "./keys.js";

export interface PayoutTarget {
  readonly payoutId: string;
}

/**
 * Stores the server's payout and revalidates balances, wallet entries (under
 * the wallet root), ledger transactions and outstanding quotes.
 */
function storePayout(queryClient: QueryClient, scope: MerchantModeScope, data: PayoutResponse) {
  queryClient.setQueryData(payoutKeys.detail(scope, data.payout.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: payoutKeys.lists(scope) }),
    queryClient.invalidateQueries({ queryKey: payoutKeys.infiniteLists(scope) }),
    queryClient.invalidateQueries({ queryKey: payoutKeys.quotes(scope) }),
    queryClient.invalidateQueries({ queryKey: walletKeys.all(scope) }),
    queryClient.invalidateQueries({ queryKey: ledgerKeys.all(scope) }),
  ]);
}

/**
 * A user-confirmed payout request. Pass the quote's fee as `expectedFeeMinor`
 * unchanged so the server can reject a fee that moved since the quote.
 */
export function useRequestPayout(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, RequestPayoutInput, PayoutResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      requestPayout(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => storePayout(queryClient, scope, data),
  });
}

export function useCancelPayout(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, PayoutTarget, PayoutResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      cancelPayout(
        context.client,
        credentialFor(context, scope),
        scope,
        input.payoutId,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => storePayout(queryClient, scope, data),
  });
}
