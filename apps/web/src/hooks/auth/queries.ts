"use client";

import { queryOptions } from "@tanstack/react-query";
import { getCurrentSession } from "../../api/auth";
import { useScopedQuery } from "../../lib/queries";
import { freshness } from "../../lib/query-client";
import type { SessionScope } from "../../lib/scope";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useSessionScope,
} from "../../lib/session-provider";
import { authKeys } from "./keys";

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
