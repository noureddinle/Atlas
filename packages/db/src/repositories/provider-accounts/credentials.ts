import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { providerAccountColumns } from "./columns.js";
import { activeProviderAccountQuery } from "./queries.js";
import type { ProviderAccountCredentials, ProviderAccountScope } from "./types.js";

export function findProviderAccountCredentials(
  db: Kysely<Database>,
  scope: ProviderAccountScope,
): Promise<ProviderAccountCredentials | undefined> {
  return db
    .selectFrom("provider_accounts")
    .select(providerAccountColumns)
    .select("credentials_encrypted")
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export function findActiveProviderAccountCredentials(
  db: Kysely<Database>,
  scope: ProviderAccountScope,
): Promise<ProviderAccountCredentials | undefined> {
  return activeProviderAccountQuery(db, scope)
    .select("provider_accounts.credentials_encrypted")
    .executeTakeFirst();
}
