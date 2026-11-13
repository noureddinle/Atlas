import type { QueryKey } from "@tanstack/react-query";
import { type SessionScope, sessionKey } from "../../lib/scope.js";

export const userKeys = {
  current: (scope: SessionScope): QueryKey => [...sessionKey(scope), "users", "me"],
};
