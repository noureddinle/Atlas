import type { Database } from "../../client/types.js";

export const walletColumns = [
  "id",
  "merchant_id",
  "mode",
  "currency",
  "tier",
  "status",
  "held_by",
  "frozen_reason",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof Database["wallets"])[];

export const qualifiedWalletColumns = walletColumns.map((column) => `wallets.${column}` as const);
