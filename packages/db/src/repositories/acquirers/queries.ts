import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { acquirerColumns } from "./columns.js";
import type { Acquirer, AcquirerPage, ListAcquirersInput } from "./types.js";
import { assertAcquirerId } from "./validation.js";

export function findAcquirerById(
  db: Kysely<Database>,
  acquirerId: number,
): Promise<Acquirer | undefined> {
  assertAcquirerId(acquirerId);
  return db
    .selectFrom("acquirers")
    .select(acquirerColumns)
    .where("id", "=", acquirerId)
    .executeTakeFirst();
}

export function findAcquirerByCode(
  db: Kysely<Database>,
  code: string,
): Promise<Acquirer | undefined> {
  return db
    .selectFrom("acquirers")
    .select(acquirerColumns)
    .where("code", "=", code)
    .executeTakeFirst();
}

export function lockAcquirerById(
  trx: Transaction<Database>,
  acquirerId: number,
): Promise<Acquirer | undefined> {
  assertAcquirerId(acquirerId);
  return trx
    .selectFrom("acquirers")
    .select(acquirerColumns)
    .where("id", "=", acquirerId)
    .forUpdate()
    .executeTakeFirst();
}

export async function listAcquirers(
  db: Kysely<Database>,
  input: ListAcquirersInput = {},
): Promise<AcquirerPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Acquirer page limit must be between 1 and 100");
  let query = db
    .selectFrom("acquirers")
    .select(acquirerColumns)
    .orderBy("id", "asc")
    .limit(limit + 1);
  if (input.include_inactive !== true) query = query.where("active", "=", true);
  if (input.after_acquirer_id !== undefined) {
    assertAcquirerId(input.after_acquirer_id);
    query = query.where("id", ">", input.after_acquirer_id);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
