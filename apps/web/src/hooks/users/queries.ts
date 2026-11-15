"use client";

import { queryOptions } from "@tanstack/react-query";
import { getCurrentUser } from "../../api/users";
import { useScopedQuery } from "../../lib/queries";
import { freshness } from "../../lib/query-client";
import type { SessionScope } from "../../lib/scope";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useSessionScope,
} from "../../lib/session-provider";
import { userKeys } from "./keys";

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
