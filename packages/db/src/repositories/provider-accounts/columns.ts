import type { Database } from "../../client/types.js";

export const providerAccountColumns = [
  "id",
  "merchant_id",
  "payment_provider_id",
  "mode",
  "external_merchant_id",
  "active",
  "created_at",
] as const satisfies readonly (keyof Database["provider_accounts"])[];

export const qualifiedProviderAccountColumns = providerAccountColumns.map(
  (column) => `provider_accounts.${column}` as const,
);
