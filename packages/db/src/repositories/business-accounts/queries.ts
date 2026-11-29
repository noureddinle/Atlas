import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { businessAccountColumns } from "./columns.js";
import type { BusinessAccount, BusinessAccountTarget } from "./types.js";

function normalizeTarget(input: BusinessAccountTarget): BusinessAccountTarget {
  return { ...billingScope(input), business_account_id: billingUuid(input.business_account_id) };
}

export function findBusinessAccountById(
  db: Kysely<Database>,
  input: BusinessAccountTarget,
): Promise<BusinessAccount | undefined> {
  const target = normalizeTarget(input);
  return db
    .selectFrom("business_accounts")
    .select(businessAccountColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.business_account_id)
    .executeTakeFirst();
}

export function findBusinessAccountsByApplications(
  db: Kysely<Database>,
  input: { merchant_id: string; application_ids: readonly string[] },
): Promise<BusinessAccount[]> {
  if (input.application_ids.length === 0) return Promise.resolve([]);
  return db
    .selectFrom("business_accounts")
    .select(businessAccountColumns)
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where("application_id", "in", input.application_ids.map(billingUuid))
    .execute();
}

/** Lock order: merchant, then business account. */
export async function lockBusinessAccountById(
  trx: Transaction<Database>,
  input: BusinessAccountTarget,
): Promise<BusinessAccount | undefined> {
  const target = normalizeTarget(input);
  if (!(await lockMerchantById(trx, target.merchant_id))) return undefined;
  return trx
    .selectFrom("business_accounts")
    .select(businessAccountColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.business_account_id)
    .forUpdate()
    .executeTakeFirst();
}
