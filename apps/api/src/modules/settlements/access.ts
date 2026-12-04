import { settlementsContract } from "@atlas/contract";
import type { DatabaseClient, SettlementScope } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../merchants/access/index.js";

export async function requireSettlementScope(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: keyof typeof settlementsContract,
): Promise<SettlementScope> {
  if (!context) throw new AppError("unauthorized", "Authentication failed.");
  if (context.principal.kind !== "session" || !context.merchant) {
    throw new AppError("forbidden", "A merchant user session is required to view settlements.");
  }
  const access = requireMerchantActor(context);
  await authorizeMerchantRead(db, access, settlementsContract[operation].config.access);
  return access.scope;
}
