import type { Database } from "../../client/types.js";

export const oauthGrantColumns = [
  "id",
  "client_id",
  "merchant_id",
  "user_id",
  "scopes",
] as const satisfies readonly (keyof Database["oauth_grants"])[];

export const qualifiedOauthGrantColumns = oauthGrantColumns.map(
  (column) => `oauth_grants.${column}` as const,
);
