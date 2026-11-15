"use client";

import type { AssistantChatResponse, AssistantJobResponse } from "@software/contract";
import { useQueryClient } from "@tanstack/react-query";
import {
  type AssistantChatInput,
  type CreateAssistantJobInput,
  chatWithAssistant,
  createAssistantJob,
} from "../../api/assistant";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { assistantKeys } from "./keys";

/**
 * Direct chat. `actions` in the reply are proposals: render them for explicit
 * confirmation and execute only through the normal refund/payout hooks.
 */
export function useAssistantChat(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  return useSubmission<MerchantModeScope, AssistantChatInput, AssistantChatResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input }) =>
      chatWithAssistant(context.client, credentialFor(context, scope), scope, input),
  });
}

/**
 * Queues a background request with one idempotency key per submission. The
 * accepted job seeds the job query; follow it with `useAssistantJob`.
 */
export function useCreateAssistantJob(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateAssistantJobInput, AssistantJobResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createAssistantJob(
        context.client,
        credentialFor(context, scope),
        scope,
        input,
        idempotencyKey,
      ),
    onSuccess: (data, { scope }) => {
      queryClient.setQueryData(assistantKeys.job(scope, data.job.id), data);
    },
  });
}
