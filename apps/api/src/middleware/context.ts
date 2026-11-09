import { AppError } from "@software/shared";
import type { AuthContext, SessionPrincipal } from "./types.js";

/** Read the identity established by middleware; this performs no authentication I/O. */
export function requireSessionPrincipal(context: AuthContext | null | undefined): SessionPrincipal {
  if (context?.principal.kind !== "session") {
    throw new AppError("unauthorized", "Authentication failed.");
  }
  return context.principal;
}
