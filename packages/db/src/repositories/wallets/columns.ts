import type { Database } from "../../client/types.js";

export const walletColumns = [
  "id",
  "merchant_id",
  "mode",
  "currency",
  "tier",
  "status",
  "payment_provider_id",
  "frozen_reason",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["wallets"])[];

export const qualifiedWalletColumns = walletColumns.map((column) => `wallets.${column}` as const);
