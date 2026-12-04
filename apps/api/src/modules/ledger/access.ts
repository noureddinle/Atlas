import type { LedgerScope } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { requireMerchantActor } from "../merchants/access/index.js";

export function requireScope(context: AuthContext | null): LedgerScope {
  return requireMerchantActor(context).scope;
}

export function requireSessionScope(context: AuthContext | null): LedgerScope {
  const scope = requireScope(context);

  if (context?.principal.kind !== "session") {
    throw new AppError("forbidden", "A user session is required for transaction history.");
  }

  return scope;
}
