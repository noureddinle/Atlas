import type { QueryKey } from "@tanstack/react-query";
import { type SessionScope, sessionKey } from "../../lib/scope";

export const authKeys = {
  /** Sanitized `{ user, session }`; seeded at login, never holds the bearer token. */
  current: (scope: SessionScope): QueryKey => [...sessionKey(scope), "auth", "current"],
};
