import type { Database } from "../../client/types.js";

export const authTokenColumns = [
  "id",
  "user_id",
  "purpose",
  "email",
  "created_at",
  "expires_at",
  "consumed_at",
  "revoked_at",
] as const satisfies readonly (keyof Database["auth_tokens"])[];

export const qualifiedAuthTokenColumns = authTokenColumns.map(
  (column) => `auth_tokens.${column}` as const,
);
