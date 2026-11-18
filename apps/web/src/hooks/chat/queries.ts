"use client";

import type { ChatRun, ChatRunResponse } from "@software/contract";
import { queryOptions } from "@tanstack/react-query";
import { getChatRun } from "../../api/chat";
import { type ApiRequestError, isTransientError, retryAfterMs } from "../../api/errors";
import { useScopedQuery } from "../../lib/queries";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
} from "../../lib/session-provider";
import { chatKeys } from "./keys";

/**
 * Bounded polling: every 2 s for about a minute (matching the API's
 * `Retry-After: 2` on creation), every 5 s until about 5 minutes, every 10 s
 * until about 15 minutes, then stop. `refetch()` can still check manually.
 */
export const chatRunPolling = {
  schedule: [
    { untilPoll: 30, delayMs: 2_000 },
    { untilPoll: 78, delayMs: 5_000 },
    { untilPoll: 138, delayMs: 10_000 },
  ],
  maxRetryAfterMs: 60_000,
} as const;

export interface ChatRunPollState {
  readonly data: ChatRunResponse | undefined;
  readonly error: ApiRequestError | null;
  readonly dataUpdateCount: number;
  readonly errorUpdateCount: number;
}

export function isTerminalChatRun(run: ChatRun | undefined): boolean {
  return run?.status === "succeeded" || run?.status === "failed";
}

/**
 * Next poll delay, or false to stop: on a terminal run, on any non-transient
 * failure (expired session, lost membership, missing run, contract errors),
 * or once the schedule is exhausted. Readable Retry-After hints are honoured.
 */
export function chatRunPollDelay(state: ChatRunPollState): number | false {
  if (isTerminalChatRun(state.data?.run)) return false;
  if (state.error !== null && !isTransientError(state.error)) return false;
  const polls = state.dataUpdateCount + state.errorUpdateCount;
  const step = chatRunPolling.schedule.find((entry) => polls < entry.untilPoll);
  if (step === undefined) return false;
  const hinted = state.error === null ? null : retryAfterMs(state.error);
  return hinted === null
    ? step.delayMs
    : Math.max(step.delayMs, Math.min(hinted, chatRunPolling.maxRetryAfterMs));
}

export function chatRunOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  chatRunId: string,
) {
  return queryOptions({
    queryKey: chatKeys.run(scope, chatRunId),
    queryFn: ({ signal }) =>
      getChatRun(context.client, credentialFor(context, scope), scope, chatRunId, {
        signal,
      }),
    // Terminal results never change; active runs are always revalidated.
    staleTime: (query) => (isTerminalChatRun(query.state.data?.run) ? Infinity : 0),
    refetchInterval: (query) => chatRunPollDelay(query.state),
  });
}

/**
 * The requesting user's run. Polls while queued or running and stops on a
 * terminal status, access loss, or when scope/run id is unavailable.
 */
export function useChatRun(
  target: MerchantModeTarget | null | undefined,
  chatRunId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && chatRunId ? { scope, chatRunId } : null,
    (args) => chatRunOptions(context, args.scope, args.chatRunId),
    ["chat", "run"],
  );
}
