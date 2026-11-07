import type { Database } from "../../client/types.js";

export const sessionColumns = [
  "id",
  "user_id",
  "created_at",
  "last_seen_at",
  "idle_expires_at",
  "expires_at",
  "revoked_at",
] as const satisfies readonly (keyof Database["auth_sessions"])[];

export const qualifiedSessionColumns = sessionColumns.map(
  (column) => `auth_sessions.${column}` as const,
);
