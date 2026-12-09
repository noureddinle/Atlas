import { moneyRulesContract } from "@atlas/contract";
import {
  type DatabaseClient,
  type DatabaseTransaction,
  findActiveUserSessionById,
  type MoneyRuleScope,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantSessionActor,
  requireMerchantSessionPolicy,
} from "../merchants/access/index.js";

export function requireMoneyRuleActor(
  context: AuthContext | null,
  operation: keyof typeof moneyRulesContract,
): MerchantSessionActor {
  return requireMerchantSessionPolicy(
    context,
    moneyRulesContract[operation].config.access,
    "An owner or admin session is required to manage money rules.",
  );
}

async function requireActiveSession(
  db: DatabaseClient,
  access: MerchantSessionActor,
): Promise<void> {
  if (!(await findActiveUserSessionById(db, access.userId, access.principal.session.id))) {
    throw new AppError("unauthorized", "Authentication failed.");
  }
}

export async function authorizeMoneyRuleRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get",
): Promise<MoneyRuleScope> {
  const access = requireMoneyRuleActor(context, operation);
  await requireActiveSession(db, access);
  await authorizeMerchantRead(db, access, moneyRulesContract[operation].config.access);
  return access.scope;
}

/** Call inside the mutation transaction, including before an idempotent replay. */
export async function authorizeMoneyRuleWrite(
  trx: DatabaseTransaction,
  access: MerchantSessionActor,
): Promise<void> {
  await authorizeMerchantWrite(trx, access, moneyRulesContract.disable.config.access);
  await requireActiveSession(trx, access);
}
