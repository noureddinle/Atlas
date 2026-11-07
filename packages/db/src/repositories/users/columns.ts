import type { Database } from "../../client/types.js";

export const userColumns = [
  "id",
  "email",
  "full_name",
  "phone",
  "preferred_lang",
  "email_verified_at",
  "disabled_at",
  "password_changed_at",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["users"])[];
