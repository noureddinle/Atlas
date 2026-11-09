import type { Database } from "../../client/types.js";

export const merchantPaymentProviderAccountColumns = [
  "id",
  "merchant_id",
  "payment_provider_id",
  "mode",
  "external_merchant_id",
  "active",
  "created_at",
] as const satisfies readonly (keyof Database["merchant_payment_provider_accounts"])[];

export const qualifiedMerchantPaymentProviderAccountColumns =
  merchantPaymentProviderAccountColumns.map(
    (column) => `merchant_payment_provider_accounts.${column}` as const,
  );
