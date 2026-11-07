import type { Database } from "../../client/types.js";

export const merchantAcquirerAccountColumns = [
  "id",
  "merchant_id",
  "acquirer_id",
  "mode",
  "external_merchant_id",
  "active",
  "created_at",
] as const satisfies readonly (keyof Database["merchant_acquirer_accounts"])[];

export const qualifiedMerchantAcquirerAccountColumns = merchantAcquirerAccountColumns.map(
  (column) => `merchant_acquirer_accounts.${column}` as const,
);
