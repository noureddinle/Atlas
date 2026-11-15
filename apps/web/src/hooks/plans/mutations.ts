"use client";

import type { PlanResponse } from "@software/contract";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  type ChangePlanStatusInput,
  type CreatePlanInput,
  changePlanStatus,
  createPlan,
  type UpdatePlanInput,
  updatePlan,
} from "../../api/plans";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { planKeys } from "./keys";

export interface NewPlan<TBody> {
  readonly productId: string;
  readonly body: TBody;
}

export interface PlanChange<TBody> extends NewPlan<TBody> {
  readonly planId: string;
}

function storePlan(
  queryClient: QueryClient,
  scope: MerchantModeScope,
  productId: string,
  data: PlanResponse,
) {
  queryClient.setQueryData(planKeys.detail(scope, productId, data.plan.id), data);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: planKeys.lists(scope, productId) }),
    queryClient.invalidateQueries({ queryKey: planKeys.infiniteLists(scope, productId) }),
  ]);
}

export function useCreatePlan(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, NewPlan<CreatePlanInput>, PlanResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createPlan(
        context.client,
        credentialFor(context, scope),
        scope,
        input.productId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => storePlan(queryClient, scope, input.productId, data),
  });
}

export function useUpdatePlan(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, PlanChange<UpdatePlanInput>, PlanResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updatePlan(
        context.client,
        credentialFor(context, scope),
        scope,
        input.productId,
        input.planId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => storePlan(queryClient, scope, input.productId, data),
  });
}

export function useChangePlanStatus(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, PlanChange<ChangePlanStatusInput>, PlanResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      changePlanStatus(
        context.client,
        credentialFor(context, scope),
        scope,
        input.productId,
        input.planId,
        input.body,
        idempotencyKey,
      ),
    onSuccess: (data, { scope, input }) => storePlan(queryClient, scope, input.productId, data),
  });
}
