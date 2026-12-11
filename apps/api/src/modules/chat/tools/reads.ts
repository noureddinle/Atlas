import {
  type AccountBalanceResponse,
  type AccountListResponse,
  CHAT_DOCUMENT_SEARCH_LIMIT,
  type ChatRecipient,
  ChatToolCallSchema,
  type ChatToolResult,
  ChatToolResultSchema,
  type ListAccountsQuery,
  type ListRecipientsQuery,
  type ListTransfersQuery,
  type PayoutQuoteQuery,
  type PayoutQuoteResponse,
  type RecipientListResponse,
  storageContract,
  type TransferListResponse,
  type TransferResponse,
} from "@atlas/contract";
import { type DatabaseClient, findActiveUserSessionById, searchDocumentChunks } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../../auth/identity/index.js";
import type { EarmarksReadService } from "../../earmarks/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../../merchants/access/index.js";
import type { PaymentsReadService } from "../../payments/index.js";
import type { PayoutsReadService } from "../../payouts/index.js";
import type { SettlementsService } from "../../settlements/index.js";
import type { WalletsService } from "../../wallets/index.js";

type Context = AuthContext | null;

export interface ChatAccountsReader {
  list(context: Context, query: ListAccountsQuery): Promise<AccountListResponse>;
  balance(context: Context, accountId: string): Promise<AccountBalanceResponse>;
}

export interface ChatRecipientsReader {
  list(context: Context, query: ListRecipientsQuery): Promise<RecipientListResponse>;
}

export interface ChatTransfersReader {
  list(context: Context, query: ListTransfersQuery): Promise<TransferListResponse>;
  get(context: Context, transferId: string): Promise<TransferResponse>;
}

export interface ChatPayoutQuoter {
  quote(context: Context, query: PayoutQuoteQuery): Promise<PayoutQuoteResponse>;
}

export interface ChatToolsOptions {
  db: DatabaseClient;
  wallets: Pick<WalletsService, "list" | "balance">;
  payments: Pick<PaymentsReadService, "list" | "get">;
  payouts: Pick<PayoutsReadService, "list" | "get">;
  settlements: Pick<SettlementsService, "list" | "get">;
  accounts: ChatAccountsReader;
  earmarks: Pick<EarmarksReadService, "list">;
  recipients: ChatRecipientsReader;
  transfers: ChatTransfersReader;
  payoutQuotes: ChatPayoutQuoter;
}

const CHAT_RECIPIENT_LIMIT = 50;

export function createChatToolsService({
  db,
  wallets,
  payments,
  payouts,
  settlements,
  accounts,
  earmarks,
  recipients,
  transfers,
  payoutQuotes,
}: ChatToolsOptions) {
  async function listChatRecipients(context: Context): Promise<ChatRecipient[]> {
    const items: ChatRecipient[] = [];

    for (const status of ["active", "pending_confirmation"] as const) {
      const remaining = CHAT_RECIPIENT_LIMIT - items.length;

      if (remaining === 0) break;

      const page = await recipients.list(context, { limit: String(remaining), status });

      for (const recipient of page.items.slice(0, remaining)) {
        if (recipient.status !== status) continue;

        items.push({
          id: recipient.id,
          merchantId: recipient.merchantId,
          displayName: recipient.displayName,
          status: recipient.status,
        });
      }
    }

    return items;
  }

  async function execute(context: Context, input: unknown): Promise<ChatToolResult> {
    const access = requireMerchantActor(context);

    if (access.principal.kind !== "session") {
      throw new AppError("forbidden", "A merchant user session is required.");
    }

    const { user, session } = access.principal;
    const activeSession = await findActiveUserSessionById(db, user.id, session.id);

    if (!activeSession) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const parsed = ChatToolCallSchema.safeParse(input);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid chat tool call.");
    }

    const call = parsed.data;

    switch (call.name) {
      case "list_accounts": {
        const { limit, cursor, kind } = call.arguments;

        return ChatToolResultSchema.parse({
          name: call.name,
          result: await accounts.list(context, {
            limit: String(limit),
            ...(cursor ? { cursor } : {}),
            ...(kind ? { kind } : {}),
          }),
        });
      }

      case "get_account_balance": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await accounts.balance(context, call.arguments.accountId),
        });
      }

      case "list_recipients": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: {
            merchantId: access.scope.merchant_id,
            items: await listChatRecipients(context),
          },
        });
      }

      case "quote_payout": {
        const query: PayoutQuoteQuery = { ...call.arguments, currency: "MAD" };

        return ChatToolResultSchema.parse({
          name: call.name,
          result: await payoutQuotes.quote(context, query),
        });
      }

      case "list_transfers": {
        const { limit, cursor } = call.arguments;

        return ChatToolResultSchema.parse({
          name: call.name,
          result: await transfers.list(context, {
            limit: String(limit),
            ...(cursor ? { cursor } : {}),
          }),
        });
      }

      case "get_transfer": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await transfers.get(context, call.arguments.transferId),
        });
      }

      case "list_earmarks": {
        const { limit, cursor } = call.arguments;

        return ChatToolResultSchema.parse({
          name: call.name,
          result: await earmarks.list(context, {
            limit: String(limit),
            archived: "false",
            ...(cursor ? { cursor } : {}),
          }),
        });
      }

      case "list_wallets": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await wallets.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_wallet_balance": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await wallets.balance(context, call.arguments.walletId),
        });
      }

      case "list_payments": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await payments.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_payment": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await payments.get(context, call.arguments.paymentId),
        });
      }

      case "list_payouts": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await payouts.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_payout": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await payouts.get(context, call.arguments.payoutId),
        });
      }

      case "list_settlements": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await settlements.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_settlement": {
        return ChatToolResultSchema.parse({
          name: call.name,
          result: await settlements.get(context, call.arguments.settlementId),
        });
      }

      case "search_documents": {
        await authorizeMerchantRead(db, access, storageContract.download.config.access);

        const chunks = await searchDocumentChunks(db, {
          ...access.scope,
          query: call.arguments.query,
          limit: CHAT_DOCUMENT_SEARCH_LIMIT,
        });

        return ChatToolResultSchema.parse({
          name: call.name,
          result: {
            items: chunks.map((chunk) => ({
              fileId: chunk.file_id,
              filename: chunk.filename,
              page: chunk.page_number,
              start: chunk.start_offset,
              end: chunk.end_offset,
              text: chunk.content,
            })),
          },
        });
      }
    }
  }

  return { execute };
}

export type ChatToolsService = ReturnType<typeof createChatToolsService>;
