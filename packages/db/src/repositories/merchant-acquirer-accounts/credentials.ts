import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { merchantAcquirerAccountColumns } from "./columns.js";
import { activeMerchantAcquirerAccountQuery } from "./queries.js";
import type { MerchantAcquirerCredentials, MerchantAcquirerScope } from "./types.js";

// Trusted gateway/configuration code only. Never expose either projection to
// assistant tools, public DTOs, logs or audit metadata.
export function findMerchantAcquirerCredentials(
  db: Kysely<Database>,
  scope: MerchantAcquirerScope,
): Promise<MerchantAcquirerCredentials | undefined> {
  return db
    .selectFrom("merchant_acquirer_accounts")
    .select(merchantAcquirerAccountColumns)
    .select("credentials_encrypted")
    .where("merchant_id", "=", scope.merchant_id)
    .where("acquirer_id", "=", scope.acquirer_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export function findActiveMerchantAcquirerCredentials(
  db: Kysely<Database>,
  scope: MerchantAcquirerScope,
): Promise<MerchantAcquirerCredentials | undefined> {
  return activeMerchantAcquirerAccountQuery(db, scope)
    .select("merchant_acquirer_accounts.credentials_encrypted")
    .executeTakeFirst();
}
