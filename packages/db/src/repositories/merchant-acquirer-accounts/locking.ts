import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { acquirerColumns } from "../acquirers/columns.js";
import { assertAcquirerId } from "../acquirers/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import type { MerchantAcquirerScope } from "./types.js";

// Consistent order: merchant, acquirer, account. SHARE allows other merchants
// to use the partner while preventing configuration changes until commit.
export async function lockMerchantAcquirerContext(
  trx: Transaction<Database>,
  scope: MerchantAcquirerScope,
) {
  assertAcquirerId(scope.acquirer_id);
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) return undefined;
  const acquirer = await trx
    .selectFrom("acquirers")
    .select(acquirerColumns)
    .where("id", "=", scope.acquirer_id)
    .forShare()
    .executeTakeFirst();
  return acquirer ? { merchant, acquirer } : undefined;
}
