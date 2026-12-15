import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockUserForAuthorization } from "../users/queries.js";
import { oauthGrantColumns, qualifiedOauthGrantColumns } from "./columns.js";
import type { ApproveOauthGrantInput, OauthGrant } from "./types.js";

/** Credentials issued before the user's last password change stop working, like sessions. */
export function issuedSincePasswordChange(createdAt: string) {
  return sql<boolean>`(
    users.password_changed_at IS NULL
    OR ${sql.ref(createdAt)} >= users.password_changed_at
  )`;
}

export function activeOauthGrants(db: Kysely<Database>) {
  return db
    .selectFrom("oauth_grants")
    .innerJoin("oauth_clients", "oauth_clients.id", "oauth_grants.client_id")
    .innerJoin("users", "users.id", "oauth_grants.user_id")
    .select(qualifiedOauthGrantColumns)
    .where("oauth_grants.revoked_at", "is", null)
    .where("oauth_clients.disabled_at", "is", null)
    .where("users.disabled_at", "is", null);
}

// The service checks the client and locks the member's access before calling this.
// Approving again keeps the same grant, so the user's other devices stay connected.
export function approveOauthGrant(
  trx: Transaction<Database>,
  input: ApproveOauthGrantInput,
): Promise<OauthGrant> {
  return trx
    .insertInto("oauth_grants")
    .values({
      client_id: input.client_id,
      merchant_id: input.merchant_id,
      user_id: input.user_id,
      scopes: [...input.scopes],
    })
    .onConflict((conflict) =>
      conflict
        .columns(["client_id", "merchant_id", "user_id"])
        .where("revoked_at", "is", null)
        .doUpdateSet((eb) => ({ scopes: eb.ref("excluded.scopes") })),
    )
    .returning(oauthGrantColumns)
    .executeTakeFirstOrThrow();
}

// Lock the user, then the grant. Every code and refresh token is consumed under this
// lock, so a replay, a password change or a revocation cannot race it.
export async function lockActiveOauthGrant(
  trx: Transaction<Database>,
  grantId: string,
): Promise<OauthGrant | undefined> {
  const grant = await activeOauthGrants(trx)
    .where("oauth_grants.id", "=", grantId)
    .executeTakeFirst();
  if (!grant || !(await lockUserForAuthorization(trx, grant.user_id))) return undefined;

  return activeOauthGrants(trx)
    .where("oauth_grants.id", "=", grantId)
    .forUpdate("oauth_grants")
    .executeTakeFirst();
}

/** Stops every code and token issued under the grant. */
export function revokeOauthGrant(
  trx: Transaction<Database>,
  grantId: string,
): Promise<OauthGrant | undefined> {
  return trx
    .updateTable("oauth_grants")
    .set({ revoked_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", grantId)
    .where("revoked_at", "is", null)
    .returning(oauthGrantColumns)
    .executeTakeFirst();
}
