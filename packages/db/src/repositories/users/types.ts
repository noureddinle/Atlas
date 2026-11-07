import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { userColumns } from "./columns.js";

type UserRow = Selectable<Database["users"]>;

export type User = Pick<UserRow, (typeof userColumns)[number]>;

export type UserCredentials = Pick<
  UserRow,
  "id" | "email" | "password_hash" | "password_changed_at" | "email_verified_at" | "disabled_at"
>;

export type CreateUserInput = Pick<UserRow, "email" | "full_name" | "password_hash"> &
  Partial<Pick<UserRow, "phone" | "preferred_lang">>;

export type UpdateUserProfileInput = Partial<
  Pick<UserRow, "full_name" | "phone" | "preferred_lang">
>;

export interface ReplaceUserPasswordInput {
  expected_password_hash: string;
  password_hash: string;
}
