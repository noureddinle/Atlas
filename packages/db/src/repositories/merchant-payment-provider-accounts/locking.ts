import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { paymentProviderColumns } from "../payment-providers/columns.js";
import { assertPaymentProviderId } from "../payment-providers/validation.js";
import type { MerchantPaymentProviderScope } from "./types.js";

// Consistent order: merchant, payment provider, account. SHARE allows other merchants
// to use the payment provider while preventing configuration changes until commit.
export async function lockMerchantPaymentProviderContext(
  trx: Transaction<Database>,
  scope: MerchantPaymentProviderScope,
) {
  assertPaymentProviderId(scope.payment_provider_id);
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) return undefined;
  const paymentProvider = await trx
    .selectFrom("payment_providers")
    .select(paymentProviderColumns)
    .where("id", "=", scope.payment_provider_id)
    .forShare()
    .executeTakeFirst();
  return paymentProvider ? { merchant, paymentProvider } : undefined;
}
