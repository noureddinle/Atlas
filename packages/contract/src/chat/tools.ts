import { z } from "zod";
import { AccountKindSchema } from "../accounts/lifecycle.js";
import { AccountBalanceResponseSchema, AccountListResponseSchema } from "../accounts/responses.js";
import { UuidSchema } from "../common/identifiers.js";
import { PositiveMinorAmountSchema } from "../common/money.js";
import { DisplayNameSchema } from "../common/text.js";
import { PdfIndexChunkSchema } from "../documents/internal.js";
import { EarmarkListResponseSchema } from "../earmarks/responses.js";
import { PaymentListResponseSchema, PaymentResponseSchema } from "../payments/responses.js";
import {
  PayoutListResponseSchema,
  PayoutQuoteResponseSchema,
  PayoutResponseSchema,
} from "../payouts/responses.js";
import { RecipientStatusSchema } from "../recipients/schemas.js";
import {
  SettlementListResponseSchema,
  SettlementResponseSchema,
} from "../settlements/responses.js";
import { StorageFileNameSchema } from "../storage/schemas.js";
import { TransferListResponseSchema, TransferResponseSchema } from "../transfers/responses.js";
import { WalletBalanceResponseSchema, WalletListResponseSchema } from "../wallets/responses.js";

export const ChatReadToolSchema = z.enum([
  "list_accounts",
  "get_account_balance",
  "list_recipients",
  "list_earmarks",
  "quote_payout",
  "list_transfers",
  "get_transfer",
  "list_wallets",
  "get_wallet_balance",
  "list_payments",
  "get_payment",
  "list_payouts",
  "get_payout",
  "list_settlements",
  "get_settlement",
  "search_documents",
]);
export type ChatReadTool = z.infer<typeof ChatReadToolSchema>;

export const ChatToolPageArgumentsSchema = z.strictObject({
  limit: z.number().int().min(1).max(50).default(20),
  cursor: UuidSchema.optional(),
});
export type ChatToolPageArguments = z.infer<typeof ChatToolPageArgumentsSchema>;

export const ChatRecipientSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  displayName: DisplayNameSchema,
  status: RecipientStatusSchema,
});
export type ChatRecipient = z.infer<typeof ChatRecipientSchema>;

/** Not paginated: at most 50 non-disabled recipients, newest first. */
export const ChatRecipientListResultSchema = z.strictObject({
  merchantId: UuidSchema,
  items: z.array(ChatRecipientSchema).max(50),
});
export type ChatRecipientListResult = z.infer<typeof ChatRecipientListResultSchema>;

/** Fastify adds currency "MAD" before calling the payout quote service. */
export const ChatPayoutQuoteArgumentsSchema = z.strictObject({
  sourceAccountId: UuidSchema,
  recipientId: UuidSchema,
  amountMinor: PositiveMinorAmountSchema,
});
export type ChatPayoutQuoteArguments = z.infer<typeof ChatPayoutQuoteArgumentsSchema>;

export const CHAT_DOCUMENT_SEARCH_LIMIT = 8;

const ChatDocumentSearchArgumentsSchema = z.strictObject({
  query: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .refine((query) => !query.includes("\0"), "Search query must not contain null bytes."),
});

const ChatDocumentSearchResultSchema = z.strictObject({
  items: z
    .array(
      PdfIndexChunkSchema.safeExtend({
        fileId: UuidSchema,
        filename: StorageFileNameSchema,
      }),
    )
    .max(CHAT_DOCUMENT_SEARCH_LIMIT),
});

export const ChatToolCallSchema = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("list_accounts"),
    arguments: ChatToolPageArgumentsSchema.extend({ kind: AccountKindSchema.optional() }),
  }),
  z.strictObject({
    name: z.literal("get_account_balance"),
    arguments: z.strictObject({ accountId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_recipients"),
    arguments: z.strictObject({}),
  }),
  z.strictObject({
    name: z.literal("list_earmarks"),
    arguments: ChatToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("quote_payout"),
    arguments: ChatPayoutQuoteArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("list_transfers"),
    arguments: ChatToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_transfer"),
    arguments: z.strictObject({ transferId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_wallets"),
    arguments: ChatToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_wallet_balance"),
    arguments: z.strictObject({ walletId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_payments"),
    arguments: ChatToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_payment"),
    arguments: z.strictObject({ paymentId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_payouts"),
    arguments: ChatToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_payout"),
    arguments: z.strictObject({ payoutId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("list_settlements"),
    arguments: ChatToolPageArgumentsSchema,
  }),
  z.strictObject({
    name: z.literal("get_settlement"),
    arguments: z.strictObject({ settlementId: UuidSchema }),
  }),
  z.strictObject({
    name: z.literal("search_documents"),
    arguments: ChatDocumentSearchArgumentsSchema,
  }),
]);
export type ChatToolCall = z.infer<typeof ChatToolCallSchema>;

export const ChatToolResultSchema = z.discriminatedUnion("name", [
  z.strictObject({ name: z.literal("list_accounts"), result: AccountListResponseSchema }),
  z.strictObject({ name: z.literal("get_account_balance"), result: AccountBalanceResponseSchema }),
  z.strictObject({ name: z.literal("list_recipients"), result: ChatRecipientListResultSchema }),
  z.strictObject({ name: z.literal("list_earmarks"), result: EarmarkListResponseSchema }),
  z.strictObject({ name: z.literal("quote_payout"), result: PayoutQuoteResponseSchema }),
  z.strictObject({ name: z.literal("list_transfers"), result: TransferListResponseSchema }),
  z.strictObject({ name: z.literal("get_transfer"), result: TransferResponseSchema }),
  z.strictObject({ name: z.literal("list_wallets"), result: WalletListResponseSchema }),
  z.strictObject({ name: z.literal("get_wallet_balance"), result: WalletBalanceResponseSchema }),
  z.strictObject({ name: z.literal("list_payments"), result: PaymentListResponseSchema }),
  z.strictObject({ name: z.literal("get_payment"), result: PaymentResponseSchema }),
  z.strictObject({ name: z.literal("list_payouts"), result: PayoutListResponseSchema }),
  z.strictObject({ name: z.literal("get_payout"), result: PayoutResponseSchema }),
  z.strictObject({ name: z.literal("list_settlements"), result: SettlementListResponseSchema }),
  z.strictObject({ name: z.literal("get_settlement"), result: SettlementResponseSchema }),
  z.strictObject({
    name: z.literal("search_documents"),
    result: ChatDocumentSearchResultSchema,
  }),
]);
export type ChatToolResult = z.infer<typeof ChatToolResultSchema>;
