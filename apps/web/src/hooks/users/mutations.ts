import type { UserResponse } from "@software/contract";
import { useQueryClient } from "@tanstack/react-query";
import { type UpdateCurrentUserInput, updateCurrentUser } from "../../api/users.js";
import type { SessionScope } from "../../lib/scope.js";
import { credentialFor, useApiContext, useSessionScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { authKeys } from "../auth/keys.js";
import { userKeys } from "./keys.js";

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
