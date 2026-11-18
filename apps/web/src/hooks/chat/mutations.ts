"use client";

import type { ChatResponse, ChatRunResponse } from "@software/contract";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ChatInput,
  type CreateChatRunInput,
  createChatRun,
  sendChatMessage,
} from "../../api/chat";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import { credentialFor, useApiContext, useMerchantModeScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { chatKeys } from "./keys";

/**
 * Direct chat. `actions` in the reply are proposals: render them for explicit
 * confirmation and execute only through the normal refund/payout hooks.
 */
export function useChat(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  return useSubmission<MerchantModeScope, ChatInput, ChatResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input }) =>
      sendChatMessage(context.client, credentialFor(context, scope), scope, input),
  });
}

/**
 * Queues a background request with one idempotency key per submission. The
 * accepted run seeds the run query; follow it with `useChatRun`.
 */
export function useCreateChatRun(target: MerchantModeTarget | null | undefined) {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<MerchantModeScope, CreateChatRunInput, ChatRunResponse>({
    scope: useMerchantModeScope(target),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      createChatRun(context.client, credentialFor(context, scope), scope, input, idempotencyKey),
    onSuccess: (data, { scope }) => {
      queryClient.setQueryData(chatKeys.run(scope, data.run.id), data);
    },
  });
}
