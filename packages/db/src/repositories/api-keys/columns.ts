import { sql } from "kysely";
import type { Database } from "../../client/types.js";
import type { ApiKeyPermission } from "../../generated/db.js";

export const apiKeyColumns = [
  "id",
  "merchant_id",
  "mode",
  "prefix",
  "label",
  "permissions",
  "created_at",
  "last_used_at",
  "expires_at",
  "revoked_at",
] as const satisfies readonly (keyof Database["api_keys"])[];

// node-postgres does not register parsers for database-specific enum-array OIDs.
// Cast to the built-in text[] type so permissions are returned as an array.
export const apiKeySelection = apiKeyColumns.map((column) =>
  column === "permissions"
    ? sql<ApiKeyPermission[]>`permissions::text[]`.as("permissions")
    : column,
);

export const qualifiedApiKeyColumns = apiKeyColumns.map((column) =>
  column === "permissions"
    ? sql<ApiKeyPermission[]>`api_keys.permissions::text[]`.as("permissions")
    : (`api_keys.${column}` as const),
);
