import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { userColumns } from "./columns.js";
import type { ReplaceUserPasswordInput, User, UserCredentials } from "./types.js";

const credentialColumns = [
  "id",
  "email",
  "password_hash",
  "password_changed_at",
  "email_verified_at",
  "disabled_at",
] as const satisfies readonly (keyof Database["users"])[];

export function findUserCredentialsByEmail(
  db: Kysely<Database>,
  email: string,
): Promise<UserCredentials | undefined> {
  return db
    .selectFrom("users")
    .select(credentialColumns)
    .where("email", "=", email)
    .executeTakeFirst();
}

export function lockUserCredentialsById(
  trx: Transaction<Database>,
  userId: string,
): Promise<UserCredentials | undefined> {
  return trx
    .selectFrom("users")
    .select(credentialColumns)
    .where("id", "=", userId)
    .forUpdate()
    .executeTakeFirst();
}

export function replaceUserPassword(
  trx: Transaction<Database>,
  userId: string,
  input: ReplaceUserPasswordInput,
): Promise<User | undefined> {
  return trx
    .updateTable("users")
    .set({
      password_hash: input.password_hash,
      password_changed_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("id", "=", userId)
    .where("password_hash", "=", input.expected_password_hash)
    .where("disabled_at", "is", null)
    .returning(userColumns)
    .executeTakeFirst();
}

export function findUserCredentialsById(
  db: Kysely<Database>,
  userId: string,
): Promise<UserCredentials | undefined> {
  return db
    .selectFrom("users")
    .select(credentialColumns)
    .where("id", "=", userId)
    .executeTakeFirst();
}
