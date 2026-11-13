import { queryOptions } from "@tanstack/react-query";
import { getCurrentUser } from "../../api/users.js";
import { useScopedQuery } from "../../lib/queries.js";
import { freshness } from "../../lib/query-client.js";
import type { SessionScope } from "../../lib/scope.js";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useSessionScope,
} from "../../lib/session-provider.js";
import { userKeys } from "./keys.js";

export function currentUserOptions(context: ApiContextValue, scope: SessionScope) {
  return queryOptions({
    queryKey: userKeys.current(scope),
    queryFn: ({ signal }) =>
      getCurrentUser(context.client, credentialFor(context, scope), { signal }),
    ...freshness.session,
  });
}

export function useCurrentUser() {
  const context = useApiContext();
  const scope = useSessionScope();
  return useScopedQuery(scope, (s) => currentUserOptions(context, s), ["users", "me"]);
}
