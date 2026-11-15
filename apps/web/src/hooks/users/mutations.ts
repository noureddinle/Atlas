"use client";

import type { UserResponse } from "@software/contract";
import { useQueryClient } from "@tanstack/react-query";
import { type UpdateCurrentUserInput, updateCurrentUser } from "../../api/users";
import type { SessionScope } from "../../lib/scope";
import { credentialFor, useApiContext, useSessionScope } from "../../lib/session-provider";
import { useSubmission } from "../../lib/submission";
import { authKeys } from "../auth/keys";
import { userKeys } from "./keys";

export function useUpdateCurrentUser() {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<SessionScope, UpdateCurrentUserInput, UserResponse>({
    scope: useSessionScope(),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      updateCurrentUser(context.client, credentialFor(context, scope), input, idempotencyKey),
    onSuccess: (data, { scope }) => {
      queryClient.setQueryData(userKeys.current(scope), data);
      return queryClient.invalidateQueries({ queryKey: authKeys.current(scope) });
    },
  });
}
