"use client";

import { type MutateOptions, type UseMutationResult, useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { createIdempotencyKey } from "../api/client";
import { type ApiRequestError, ScopeUnavailableError } from "../api/errors";
import { sessionIdOf } from "./scope";
import { useApiContext, useSession } from "./session-provider";

/**
 * One logical write: the scope selected when it was submitted, the exact
 * input, and the idempotency key generated before the first attempt.
 */
export interface Submission<TScope, TInput> {
  readonly scope: TScope | null;
  readonly input: TInput;
  readonly idempotencyKey: string;
}

export interface BoundSubmission<TScope, TInput> extends Submission<TScope, TInput> {
  readonly scope: TScope;
}

export interface UseSubmissionOptions<TScope, TInput, TData> {
  /** Scope at render time; captured into the submission when `mutate` is called. */
  readonly scope: TScope | null;
  readonly mutationFn: (submission: BoundSubmission<TScope, TInput>) => Promise<TData>;
  /**
   * Cache effects for the submission's own scope. Skipped when the session
   * that submitted it is no longer current.
   */
  readonly onSuccess?: (data: TData, submission: BoundSubmission<TScope, TInput>) => unknown;
  /** Results hold one-time secrets or the input holds passwords: drop state once unobserved. */
  readonly sensitive?: boolean;
}

export type SubmitOptions<TScope, TInput, TData> = MutateOptions<
  TData,
  ApiRequestError,
  Submission<TScope, TInput>
>;

export type SubmissionMutation<TScope, TInput, TData> = Omit<
  UseMutationResult<TData, ApiRequestError, Submission<TScope, TInput>>,
  "mutate" | "mutateAsync"
> & {
  mutate(input: TInput, options?: SubmitOptions<TScope, TInput, TData>): void;
  mutateAsync(input: TInput, options?: SubmitOptions<TScope, TInput, TData>): Promise<TData>;
  /**
   * Resubmits the last submission unchanged: same scope, input and
   * idempotency key, so the server can replay instead of duplicating.
   */
  resubmit(): void;
};

/**
 * Mutation wrapper that captures scope and an idempotency key per submission.
 * Hook-level callbacks of a pending TanStack mutation are replaced on every
 * render, so cache effects read the scope from the submission, never from
 * the render closure.
 */
export function useSubmission<TScope, TInput, TData>(
  options: UseSubmissionOptions<TScope, TInput, TData>,
): SubmissionMutation<TScope, TInput, TData> {
  const { sessions } = useApiContext();
  const { sessionId: currentSessionId } = useSession();
  const { mutationFn, onSuccess } = options;
  const mutation = useMutation<TData, ApiRequestError, Submission<TScope, TInput>>({
    mutationFn: async (submission) => {
      const { scope } = submission;
      if (scope === null) throw new ScopeUnavailableError();
      return mutationFn({ ...submission, scope });
    },
    onSuccess: async (data, submission) => {
      const { scope } = submission;
      if (scope === null || onSuccess === undefined) return;
      const sessionId = sessionIdOf(submission);
      if (sessionId !== null && !sessions.isCurrent(sessionId)) return;
      await onSuccess(data, { ...submission, scope });
    },
    ...(options.sensitive ? { gcTime: 0 } : {}),
  });

  const { reset, variables } = mutation;
  const submittedSessionId = sessionIdOf(variables);
  useEffect(() => {
    // Results of an ended session must not stay on screen for the next one.
    if (submittedSessionId !== null && submittedSessionId !== currentSessionId) reset();
  }, [submittedSessionId, currentSessionId, reset]);

  const submission = (input: TInput): Submission<TScope, TInput> => ({
    scope: options.scope,
    input,
    idempotencyKey: createIdempotencyKey(),
  });

  return {
    ...mutation,
    mutate: (input, mutateOptions) => mutation.mutate(submission(input), mutateOptions),
    mutateAsync: (input, mutateOptions) => mutation.mutateAsync(submission(input), mutateOptions),
    resubmit: () => {
      if (variables !== undefined) mutation.mutate(variables);
    },
  };
}
