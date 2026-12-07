import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { mainAccountOpeningColumns } from "./columns.js";
import type { MainAccountOpening, MainAccountOpeningTarget } from "./types.js";

function normalizeTarget(input: MainAccountOpeningTarget): MainAccountOpeningTarget {
  return {
    ...billingScope(input),
    main_account_opening_id: billingUuid(input.main_account_opening_id),
  };
}

export function findMainAccountOpeningById(
  db: Kysely<Database>,
  input: MainAccountOpeningTarget,
): Promise<MainAccountOpening | undefined> {
  const target = normalizeTarget(input);
  return db
    .selectFrom("main_account_openings")
    .select(mainAccountOpeningColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.main_account_opening_id)
    .executeTakeFirst();
}

export function findMainAccountOpeningsByApplications(
  db: Kysely<Database>,
  input: { merchant_id: string; application_ids: readonly string[] },
): Promise<MainAccountOpening[]> {
  if (input.application_ids.length === 0) return Promise.resolve([]);
  return db
    .selectFrom("main_account_openings")
    .select(mainAccountOpeningColumns)
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where("application_id", "in", input.application_ids.map(billingUuid))
    .execute();
}

/** Lock order: merchant, then Main account opening. */
export async function lockMainAccountOpeningById(
  trx: Transaction<Database>,
  input: MainAccountOpeningTarget,
): Promise<MainAccountOpening | undefined> {
  const target = normalizeTarget(input);
  if (!(await lockMerchantById(trx, target.merchant_id))) return undefined;
  return trx
    .selectFrom("main_account_openings")
    .select(mainAccountOpeningColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.main_account_opening_id)
    .forUpdate()
    .executeTakeFirst();
}
