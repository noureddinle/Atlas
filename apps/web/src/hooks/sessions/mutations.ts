import type { AcknowledgedResponse } from "@software/contract";
import { useQueryClient } from "@tanstack/react-query";
import { revokeUserSession } from "../../api/sessions.js";
import type { SessionScope } from "../../lib/scope.js";
import { credentialFor, useApiContext, useSessionScope } from "../../lib/session-provider.js";
import { useSubmission } from "../../lib/submission.js";
import { userSessionKeys } from "./keys.js";

export interface RevokeUserSessionInput {
  readonly sessionId: string;
}

/** Revoking the current session ends it locally as well. */
export function useRevokeUserSession() {
  const context = useApiContext();
  const queryClient = useQueryClient();
  return useSubmission<SessionScope, RevokeUserSessionInput, AcknowledgedResponse>({
    scope: useSessionScope(),
    mutationFn: ({ scope, input, idempotencyKey }) =>
      revokeUserSession(
        context.client,
        credentialFor(context, scope),
        input.sessionId,
        idempotencyKey,
      ),
    onSuccess: (_data, { scope, input }) => {
      if (input.sessionId === scope.sessionId) {
        context.sessions.end(scope.sessionId, "revoked");
        return;
      }
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: userSessionKeys.lists(scope) }),
        queryClient.invalidateQueries({ queryKey: userSessionKeys.infiniteLists(scope) }),
      ]);
    },
  });
}
