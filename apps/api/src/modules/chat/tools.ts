import {
  ChatToolCallSchema,
  type ChatToolResult,
  ChatToolResultSchema,
  walletsContract,
} from "@atlas/contract";
import { type DatabaseClient, findActiveUserSessionById } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../merchants/access/index.js";
import type { PaymentsReadService } from "../payments/index.js";
import type { PayoutsReadService } from "../payouts/index.js";
import type { SettlementsService } from "../settlements/index.js";
import type { WalletsService } from "../wallets/index.js";

export interface ChatToolsOptions {
  db: DatabaseClient;
  wallets: Pick<WalletsService, "list" | "balance">;
  payments: Pick<PaymentsReadService, "list" | "get">;
  payouts: Pick<PayoutsReadService, "list" | "get">;
  settlements: Pick<SettlementsService, "list" | "get">;
}

export function createChatToolsService({
  db,
  wallets,
  payments,
  payouts,
  settlements,
}: ChatToolsOptions) {
  async function execute(context: AuthContext | null, input: unknown): Promise<ChatToolResult> {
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
      case "list_wallets": {
        await authorizeMerchantRead(db, access, walletsContract.list.config.access);

        return ChatToolResultSchema.parse({
          name: call.name,
          result: await wallets.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_wallet_balance": {
        await authorizeMerchantRead(db, access, walletsContract.balance.config.access);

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
    }
  }

  return { execute };
}

export type ChatToolsService = ReturnType<typeof createChatToolsService>;
