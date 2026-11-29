import { accountApplicationsContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../merchants/access/index.js";

type Operation = keyof typeof accountApplicationsContract;

/** Applications are session-only for owners and admins. */
export function requireApplicationActor(context: AuthContext | null) {
  const access = requireMerchantActor(context);
  const { principal } = access;

  if (principal.kind !== "session") {
    throw new AppError("forbidden", "An owner or admin session is required.");
  }

  return { ...access, userId: principal.user.id };
}

export type ApplicationActor = ReturnType<typeof requireApplicationActor>;

export function authorizeApplicationWrite(
  trx: DatabaseTransaction,
  access: ApplicationActor,
  operation: Operation,
): Promise<void> {
  return authorizeMerchantWrite(trx, access, accountApplicationsContract[operation].config.access);
}

export async function authorizeApplicationRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: Operation,
) {
  const access = requireApplicationActor(context);
  await authorizeMerchantRead(db, access, accountApplicationsContract[operation].config.access);
  return access.scope;
}
