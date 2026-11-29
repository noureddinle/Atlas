import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { billingScope, billingUuid } from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import { accountApplicationColumns } from "./columns.js";
import type {
  AccountApplication,
  AccountApplicationPage,
  AccountApplicationTarget,
  ListAccountApplicationsInput,
} from "./types.js";
import { normalizeApplicationTarget } from "./validation.js";

function applicationById(db: Kysely<Database>, input: AccountApplicationTarget) {
  const target = normalizeApplicationTarget(input);

  return db
    .selectFrom("account_applications")
    .select(accountApplicationColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.application_id);
}

export function findAccountApplicationById(
  db: Kysely<Database>,
  input: AccountApplicationTarget,
): Promise<AccountApplication | undefined> {
  return applicationById(db, input).executeTakeFirst();
}

/** Lock order: merchant, then application. */
export async function lockAccountApplicationById(
  trx: Transaction<Database>,
  input: AccountApplicationTarget,
): Promise<AccountApplication | undefined> {
  const target = normalizeApplicationTarget(input);
  if (!(await lockMerchantById(trx, target.merchant_id))) return undefined;
  return applicationById(trx, target).forUpdate().executeTakeFirst();
}

export async function listAccountApplications(
  db: Kysely<Database>,
  input: ListAccountApplicationsInput,
): Promise<AccountApplicationPage> {
  const scope = billingScope(input);
  const limit = pageLimit(input.limit, "Account applications");

  let query = db
    .selectFrom("account_applications")
    .select(accountApplicationColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);

  if (input.after_application_id !== undefined) {
    const after = billingUuid(input.after_application_id);
    query = query.where(sql<boolean>`
      (account_applications.created_at, account_applications.id) < (
        SELECT cursor.created_at, cursor.id FROM public.account_applications AS cursor
        WHERE cursor.id = ${after}::uuid AND cursor.merchant_id = ${scope.merchant_id}::uuid
      )
    `);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);

  return { items, next_cursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}
