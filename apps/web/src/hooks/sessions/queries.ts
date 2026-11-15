"use client";

import { queryOptions } from "@tanstack/react-query";
import { listUserSessions, type UserSessionListQuery } from "../../api/sessions";
import {
  cursorInfiniteOptions,
  useScopedInfiniteQuery,
  useScopedQuery,
  withCursor,
} from "../../lib/queries";
import { freshness } from "../../lib/query-client";
import { keepPreviousWithin, type SessionScope } from "../../lib/scope";
import {
  type ApiContextValue,
  credentialFor,
  useApiContext,
  useSessionScope,
} from "../../lib/session-provider";
import { type UserSessionListFilters, userSessionKeys } from "./keys";

export function userSessionListOptions(
  context: ApiContextValue,
  scope: SessionScope,
  query: UserSessionListQuery = {},
) {
  return queryOptions({
    queryKey: userSessionKeys.list(scope, query),
    queryFn: ({ signal }) =>
      listUserSessions(context.client, credentialFor(context, scope), query, { signal }),
    ...freshness.session,
    placeholderData: keepPreviousWithin(userSessionKeys.lists(scope)),
  });
}

export function userSessionInfiniteOptions(
  context: ApiContextValue,
  scope: SessionScope,
  filters: UserSessionListFilters = {},
) {
  return cursorInfiniteOptions({
    queryKey: userSessionKeys.infinite(scope, filters),
    placeholderScope: userSessionKeys.infiniteLists(scope),
    staleTime: freshness.session.staleTime,
    fetchPage: (cursor, signal) =>
      listUserSessions(context.client, credentialFor(context, scope), withCursor(filters, cursor), {
        signal,
      }),
  });
}

export function useUserSessions(query: UserSessionListQuery = {}) {
  const context = useApiContext();
  const scope = useSessionScope();
  return useScopedQuery(scope, (s) => userSessionListOptions(context, s, query), [
    "user-sessions",
    "list",
  ]);
}

export function useInfiniteUserSessions(filters: UserSessionListFilters = {}) {
  const context = useApiContext();
  const scope = useSessionScope();
  return useScopedInfiniteQuery(scope, (s) => userSessionInfiniteOptions(context, s, filters), [
    "user-sessions",
    "infinite",
  ]);
}
