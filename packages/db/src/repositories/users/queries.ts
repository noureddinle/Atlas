import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { userColumns } from "./columns.js";
import type { User } from "./types.js";

export function findUserById(db: Kysely<Database>, userId: string): Promise<User | undefined> {
  return db.selectFrom("users").select(userColumns).where("id", "=", userId).executeTakeFirst();
}

export function findUserByEmail(db: Kysely<Database>, email: string): Promise<User | undefined> {
  return db.selectFrom("users").select(userColumns).where("email", "=", email).executeTakeFirst();
}

export function lockUserById(
  trx: Transaction<Database>,
  userId: string,
): Promise<User | undefined> {
  return trx
    .selectFrom("users")
    .select(userColumns)
    .where("id", "=", userId)
    .forUpdate()
    .executeTakeFirst();
}

export function lockUserForAuthorization(
  trx: Transaction<Database>,
  userId: string,
): Promise<User | undefined> {
  return trx
    .selectFrom("users")
    .select(userColumns)
    .where("id", "=", userId)
    .forNoKeyUpdate()
    .executeTakeFirst();
}
