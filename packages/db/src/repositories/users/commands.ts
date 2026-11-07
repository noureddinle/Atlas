import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { userColumns } from "./columns.js";
import { findUserById } from "./queries.js";
import type { CreateUserInput, UpdateUserProfileInput, User } from "./types.js";

export function createUser(
  trx: Transaction<Database>,
  input: CreateUserInput,
): Promise<User | undefined> {
  return trx
    .insertInto("users")
    .values({
      email: input.email,
      full_name: input.full_name,
      password_hash: input.password_hash,
      phone: input.phone ?? null,
      preferred_lang: input.preferred_lang ?? "fr",
      password_changed_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) => conflict.column("email").doNothing())
    .returning(userColumns)
    .executeTakeFirst();
}

export function updateUserProfile(
  trx: Transaction<Database>,
  userId: string,
  input: UpdateUserProfileInput,
): Promise<User | undefined> {
  const changes: UpdateUserProfileInput = {};

  if (input.full_name !== undefined) changes.full_name = input.full_name;
  if (input.phone !== undefined) changes.phone = input.phone;
  if (input.preferred_lang !== undefined) changes.preferred_lang = input.preferred_lang;

  if (Object.keys(changes).length === 0) return findUserById(trx, userId);

  return trx
    .updateTable("users")
    .set({ ...changes, updated_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", userId)
    .returning(userColumns)
    .executeTakeFirst();
}

export function verifyUserEmail(
  trx: Transaction<Database>,
  userId: string,
  expectedEmail: string,
): Promise<User | undefined> {
  return trx
    .updateTable("users")
    .set({
      email_verified_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("id", "=", userId)
    .where("email", "=", expectedEmail)
    .where("email_verified_at", "is", null)
    .where("disabled_at", "is", null)
    .returning(userColumns)
    .executeTakeFirst();
}

export function disableUser(trx: Transaction<Database>, userId: string): Promise<User | undefined> {
  return trx
    .updateTable("users")
    .set({
      disabled_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("id", "=", userId)
    .where("disabled_at", "is", null)
    .returning(userColumns)
    .executeTakeFirst();
}

export function enableUser(trx: Transaction<Database>, userId: string): Promise<User | undefined> {
  return trx
    .updateTable("users")
    .set({ disabled_at: null, updated_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", userId)
    .where("disabled_at", "is not", null)
    .returning(userColumns)
    .executeTakeFirst();
}
