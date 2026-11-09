import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { merchantPaymentProviderAccountColumns } from "./columns.js";
import { activeMerchantPaymentProviderAccountQuery } from "./queries.js";
import type { MerchantPaymentProviderCredentials, MerchantPaymentProviderScope } from "./types.js";

// Trusted gateway/configuration code only. Never expose either projection to
// assistant tools, public DTOs, logs or audit metadata.
export function findMerchantPaymentProviderCredentials(
  db: Kysely<Database>,
  scope: MerchantPaymentProviderScope,
): Promise<MerchantPaymentProviderCredentials | undefined> {
  return db
    .selectFrom("merchant_payment_provider_accounts")
    .select(merchantPaymentProviderAccountColumns)
    .select("credentials_encrypted")
    .where("merchant_id", "=", scope.merchant_id)
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}

export function findActiveMerchantPaymentProviderCredentials(
  db: Kysely<Database>,
  scope: MerchantPaymentProviderScope,
): Promise<MerchantPaymentProviderCredentials | undefined> {
  return activeMerchantPaymentProviderAccountQuery(db, scope)
    .select("merchant_payment_provider_accounts.credentials_encrypted")
    .executeTakeFirst();
}
