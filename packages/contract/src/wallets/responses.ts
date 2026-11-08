import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { WalletBalanceSchema, WalletLimitsSchema, WalletSchema } from "./schemas.js";

export const WalletResponseSchema = z.strictObject({ wallet: WalletSchema });
export type WalletResponse = z.infer<typeof WalletResponseSchema>;

export const WalletListResponseSchema = pageSchema(WalletSchema);
export type WalletListResponse = z.infer<typeof WalletListResponseSchema>;

export const WalletBalanceResponseSchema = z.strictObject({
  wallet: WalletSchema,
  balance: WalletBalanceSchema,
});
export type WalletBalanceResponse = z.infer<typeof WalletBalanceResponseSchema>;

export const WalletLimitsResponseSchema = z.strictObject({ limits: WalletLimitsSchema });
export type WalletLimitsResponse = z.infer<typeof WalletLimitsResponseSchema>;
