import { queryOptions } from "@tanstack/react-query";
import { getCurrentSession } from "../../api/auth.js";
import { useScopedQuery } from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import type { SessionScope } from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useSessionScope,
} from "../../lib/session-provider.js";
import { authKeys } from "./keys.js";

export function currentSessionOptions(context: ApiContextValue, scope: SessionScope) {
  return queryOptions({
    queryKey: authKeys.current(scope),
    queryFn: ({ signal }) =>
      getCurrentSession(context.client, credentialFor(context, scope), { signal }),
    ...freshness.session,
  });
}

/** The signed-in user and session; disabled while signed out. */
export function useCurrentSession() {
  const context = useApiContext();
  const scope = useSessionScope();
  return useScopedQuery(scope, (s) => currentSessionOptions(context, s), ["auth", "current"]);
}
