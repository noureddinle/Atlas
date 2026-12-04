import type { WalletScope } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import { requireMerchantActor } from "../merchants/access/index.js";

export function requireScope(context: AuthContext | null): WalletScope {
  return { ...requireMerchantActor(context).scope, currency: "MAD" };
}
