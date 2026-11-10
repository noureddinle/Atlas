import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import {
  PaymentListResponseSchema,
  PaymentResponseSchema,
} from "../payments/responses.js";
import {
  WalletBalanceResponseSchema,
  WalletListResponseSchema,
} from "../wallets/responses.js";
import {
  PayoutListResponseSchema,
  PayoutResponseSchema,
} from "../payouts/responses.js";
import {
  SettlementListResponseSchema,
  SettlementResponseSchema,
} from "../settlements/responses.js";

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

export const AssistantToolPageArgumentsSchema = z.strictObject({
  limit: z.number().int().min(1).max(50).default(20),
  cursor: UuidSchema.optional(),
});
export type AssistantToolPageArguments = z.infer<
  typeof AssistantToolPageArgumentsSchema
>;

export const AssistantToolCallSchema = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("list_wallets"),
    arguments: AssistantToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_wallet_balance"),
    arguments: z.strictObject({ walletId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_payments"),
    arguments: AssistantToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_payment"),
    arguments: z.strictObject({ paymentId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_payouts"),
    arguments: AssistantToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_payout"),
    arguments: z.strictObject({ payoutId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_settlements"),
    arguments: AssistantToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_settlement"),
    arguments: z.strictObject({ settlementId: UuidSchema }),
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
  z.strictObject({
    name: z.literal("list_payments"),
    result: PaymentListResponseSchema,
  }),
  z.strictObject({
    name: z.literal("get_payment"),
    result: PaymentResponseSchema,
  }),
  z.strictObject({
    name: z.literal("list_payouts"),
    result: PayoutListResponseSchema,
  }),
  z.strictObject({
    name: z.literal("get_payout"),
    result: PayoutResponseSchema,
  }),
  z.strictObject({
    name: z.literal("list_settlements"),
    result: SettlementListResponseSchema,
  }),
  z.strictObject({
    name: z.literal("get_settlement"),
    result: SettlementResponseSchema,
  }),
]);
export type AssistantToolResult = z.infer<typeof AssistantToolResultSchema>;
