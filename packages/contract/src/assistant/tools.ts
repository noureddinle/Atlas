import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import {
  WalletBalanceResponseSchema,
  WalletListResponseSchema,
} from "../wallets/responses.js";

export const AssistantReadToolSchema = z.enum([
  "list_wallets",
  "get_wallet_balance",
  "list_payments",
  "get_payment",
  "list_payouts",
  "get_payout",
  "list_settlements",
  "get_settlement",
  "list_payout_destinations",
]);
export type AssistantReadTool = z.infer<typeof AssistantReadToolSchema>;

export const AssistantToolCallSchema = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("list_wallets"),
    arguments: z.strictObject({
      limit: z.number().int().min(1).max(50).default(20),
      cursor: UuidSchema.optional(),
    }),
  }),
  z.strictObject({
    name: z.literal("get_wallet_balance"),
    arguments: z.strictObject({
      walletId: UuidSchema,
    }),
  }),
]);
export type AssistantToolCall = z.infer<typeof AssistantToolCallSchema>;

export const AssistantToolResultSchema = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("list_wallets"),
    result: WalletListResponseSchema,
  }),
  z.strictObject({
    name: z.literal("get_wallet_balance"),
    result: WalletBalanceResponseSchema,
  }),
]);
export type AssistantToolResult = z.infer<typeof AssistantToolResultSchema>;