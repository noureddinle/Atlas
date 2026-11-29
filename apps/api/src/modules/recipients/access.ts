import { recipientsContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../merchants/access/index.js";

type Operation = keyof typeof recipientsContract;

/** Recipients are managed by owner and admin sessions only. */
export function requireRecipientActor(context: AuthContext | null) {
  const access = requireMerchantActor(context);
  const { principal } = access;

  if (principal.kind !== "session") {
    throw new AppError("forbidden", "An owner or admin session is required to manage recipients.");
  }

  return { ...access, userId: principal.user.id };
}

export type RecipientActor = ReturnType<typeof requireRecipientActor>;

/** Runs inside the mutation transaction, including before an idempotent replay. */
export function authorizeRecipientWrite(
  trx: DatabaseTransaction,
  access: RecipientActor,
  operation: Operation,
): Promise<void> {
  return authorizeMerchantWrite(trx, access, recipientsContract[operation].config.access);
}

export async function authorizeRecipientRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: Operation,
) {
  const access = requireRecipientActor(context);
  await authorizeMerchantRead(db, access, recipientsContract[operation].config.access);
  return access.scope;
}
