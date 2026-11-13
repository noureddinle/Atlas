import type { AssistantJob, AssistantJobResponse } from "@software/contract";
import { queryOptions } from "@tanstack/react-query";
import { getAssistantJob } from "../../api/assistant.js";
import { type ApiRequestError, isTransientError, retryAfterMs } from "../../api/errors.js";
import { useScopedQuery } from "../../lib/queries.js";
import type { MerchantModeScope, MerchantModeTarget } from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useMerchantModeScope,
} from "../../lib/session-provider.js";
import { assistantKeys } from "./keys.js";

/**
 * Bounded polling: every 2 s for about a minute (matching the API's
 * `Retry-After: 2` on creation), every 5 s until about 5 minutes, every 10 s
 * until about 15 minutes, then stop. `refetch()` can still check manually.
 */
export const assistantJobPolling = {
  schedule: [
    { untilPoll: 30, delayMs: 2_000 },
    { untilPoll: 78, delayMs: 5_000 },
    { untilPoll: 138, delayMs: 10_000 },
  ],
  maxRetryAfterMs: 60_000,
} as const;

export interface AssistantJobPollState {
  readonly data: AssistantJobResponse | undefined;
  readonly error: ApiRequestError | null;
  readonly dataUpdateCount: number;
  readonly errorUpdateCount: number;
}

export function isTerminalAssistantJob(job: AssistantJob | undefined): boolean {
  return job?.status === "succeeded" || job?.status === "failed";
}

/**
 * Next poll delay, or false to stop: on a terminal job, on any non-transient
 * failure (expired session, lost membership, missing job, contract errors),
 * or once the schedule is exhausted. Readable Retry-After hints are honoured.
 */
export function assistantJobPollDelay(state: AssistantJobPollState): number | false {
  if (isTerminalAssistantJob(state.data?.job)) return false;
  if (state.error !== null && !isTransientError(state.error)) return false;
  const polls = state.dataUpdateCount + state.errorUpdateCount;
  const step = assistantJobPolling.schedule.find((entry) => polls < entry.untilPoll);
  if (step === undefined) return false;
  const hinted = state.error === null ? null : retryAfterMs(state.error);
  return hinted === null
    ? step.delayMs
    : Math.max(step.delayMs, Math.min(hinted, assistantJobPolling.maxRetryAfterMs));
}

export function assistantJobOptions(
  context: ApiContextValue,
  scope: MerchantModeScope,
  assistantJobId: string,
) {
  return queryOptions({
    queryKey: assistantKeys.job(scope, assistantJobId),
    queryFn: ({ signal }) =>
      getAssistantJob(context.client, credentialFor(context, scope), scope, assistantJobId, {
        signal,
      }),
    // Terminal results never change; active jobs are always revalidated.
    staleTime: (query) => (isTerminalAssistantJob(query.state.data?.job) ? Infinity : 0),
    refetchInterval: (query) => assistantJobPollDelay(query.state),
  });
}

/**
 * The requesting user's job. Polls while queued or running and stops on a
 * terminal status, access loss, or when scope/job id is unavailable.
 */
export function useAssistantJob(
  target: MerchantModeTarget | null | undefined,
  assistantJobId: string | null | undefined,
) {
  const context = useApiContext();
  const scope = useMerchantModeScope(target);
  return useScopedQuery(
    scope && assistantJobId ? { scope, assistantJobId } : null,
    (args) => assistantJobOptions(context, args.scope, args.assistantJobId),
    ["assistant", "job"],
  );
}
