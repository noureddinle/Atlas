import type { QueryKey } from "@tanstack/react-query";
import type { UserSessionListQuery } from "../../api/sessions.js";
import { type SessionScope, sessionKey } from "../../lib/scope.js";

export type UserSessionListFilters = Omit<UserSessionListQuery, "cursor">;

/** The signed-in user's sessions, as listed by `GET /v1/sessions`. */
export const userSessionKeys = {
  all: (scope: SessionScope): QueryKey => [...sessionKey(scope), "user-sessions"],
  lists: (scope: SessionScope): QueryKey => [...userSessionKeys.all(scope), "list"],
  list: (scope: SessionScope, query: UserSessionListQuery): QueryKey => [
    ...userSessionKeys.lists(scope),
    query,
  ],
  infiniteLists: (scope: SessionScope): QueryKey => [...userSessionKeys.all(scope), "infinite"],
  infinite: (scope: SessionScope, filters: UserSessionListFilters): QueryKey => [
    ...userSessionKeys.infiniteLists(scope),
    filters,
  ],
};
