import type { Kysely, Transaction } from "kysely";
import type { Database } from "./types.js";

export function withTransaction<T>(
  db: Kysely<Database>,
  fn: (trx: Transaction<Database>) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(fn);
}
