import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import type { CreateOauthClientInput, OauthClient } from "./types.js";

export async function createOauthClient(
  trx: Transaction<Database>,
  input: CreateOauthClientInput,
): Promise<OauthClient> {
  const redirectUris = [...new Set(input.redirect_uris)];
  if (redirectUris.length === 0) {
    throw new RangeError("An OAuth client needs at least one redirect URI");
  }

  const client = await trx
    .insertInto("oauth_clients")
    .values({ name: input.name })
    .returning(["id", "name"])
    .executeTakeFirstOrThrow();

  await trx
    .insertInto("oauth_client_redirect_uris")
    .values(redirectUris.map((redirect_uri) => ({ client_id: client.id, redirect_uri })))
    .execute();

  return { ...client, redirect_uris: redirectUris };
}

export function findActiveOauthClient(
  db: Kysely<Database>,
  clientId: string,
): Promise<OauthClient | undefined> {
  return db
    .selectFrom("oauth_clients")
    .select([
      "id",
      "name",
      sql<string[]>`ARRAY(
        SELECT registered.redirect_uri
        FROM public.oauth_client_redirect_uris AS registered
        WHERE registered.client_id = oauth_clients.id
        ORDER BY registered.redirect_uri
      )`.as("redirect_uris"),
    ])
    .where("id", "=", clientId)
    .where("disabled_at", "is", null)
    .executeTakeFirst();
}
