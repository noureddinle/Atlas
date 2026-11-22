import { transactionsContract } from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  type TransactionScope,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import {
  type AuthContext,
  requireSessionPrincipal,
} from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  requireMerchantActor,
} from "../merchants/access/index.js";

export async function authorizeTransactionRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: keyof typeof transactionsContract,
): Promise<TransactionScope> {
  const principal = requireSessionPrincipal(context);
  const access = requireMerchantActor(context);

  const session = await findActiveUserSessionById(
    db,
    principal.user.id,
    principal.session.id,
  );

  if (!session) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  await authorizeMerchantRead(
    db,
    access,
    transactionsContract[operation].config.access,
  );

  return access.scope;
}