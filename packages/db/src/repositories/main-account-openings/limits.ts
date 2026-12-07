import type { Kysely, Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import { billingCurrency } from "../shared/billing.js";

type AccountLimitProfile = Selectable<Database["account_limit_profiles"]>;

export function findAccountLimitProfile(
  db: Kysely<Database>,
  scope: Pick<AccountLimitProfile, "payment_provider_id" | "currency">,
): Promise<AccountLimitProfile | undefined> {
  assertPaymentProviderId(scope.payment_provider_id);
  const currency = billingCurrency(scope.currency);

  return db
    .selectFrom("account_limit_profiles")
    .select([
      "id",
      "payment_provider_id",
      "currency",
      "max_balance_minor",
      "max_monthly_in_minor",
      "max_single_txn_minor",
    ])
    .where("payment_provider_id", "=", scope.payment_provider_id)
    .where("currency", "=", currency)
    .executeTakeFirst();
}
