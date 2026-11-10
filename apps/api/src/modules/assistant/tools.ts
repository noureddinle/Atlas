import {
  AssistantToolCallSchema,
  AssistantToolResultSchema,
  walletsContract,
  type AssistantToolResult,
} from "@software/contract";
import {
  findActiveUserSessionById,
  type DatabaseClient,
} from "@software/db";
import { AppError } from "@software/shared";
import {
  authorizeMerchantRead,
  requireMerchantActor,
  type AuthContext,
} from "../../middleware/index.js";
import type { PaymentsReadService } from "../payments/reads.js";
import type { WalletsService } from "../wallets/service.js";
import type { PayoutsReadService } from "../payouts/reads.js";
import type { SettlementsService } from "../settlements/service.js";

export interface AssistantToolsOptions {
  db: DatabaseClient;
  wallets: Pick<WalletsService, "list" | "balance">;
  payments: Pick<PaymentsReadService, "list" | "get">;
  payouts: Pick<PayoutsReadService, "list" | "get">;
  settlements: Pick<SettlementsService, "list" | "get">;
}

export function createAssistantToolsService({
  db,
  wallets,
  payments,
  payouts,
  settlements,
}: AssistantToolsOptions) {
  async function execute(
    context: AuthContext | null,
    input: unknown,
  ): Promise<AssistantToolResult> {
    const access = requireMerchantActor(context);

    if (access.principal.kind !== "session") {
      throw new AppError(
        "forbidden",
        "A merchant user session is required.",
      );
    }

    const { user, session } = access.principal;
    const activeSession = await findActiveUserSessionById(
      db,
      user.id,
      session.id,
    );

    if (!activeSession) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    const parsed = AssistantToolCallSchema.safeParse(input);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid assistant tool call.",
      );
    }

    const call = parsed.data;

    switch (call.name) {
      case "list_wallets": {
        await authorizeMerchantRead(
          db,
          access,
          walletsContract.list.config.access,
        );

        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await wallets.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_wallet_balance": {
        await authorizeMerchantRead(
          db,
          access,
          walletsContract.balance.config.access,
        );

        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await wallets.balance(
            context,
            call.arguments.walletId,
          ),
        });
      }

      case "list_payments": {
        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await payments.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_payment": {
        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await payments.get(
            context,
            call.arguments.paymentId,
          ),
        });
      }

      case "list_payouts": {
        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await payouts.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_payout": {
        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await payouts.get(
            context,
            call.arguments.payoutId,
          ),
        });
      }

      case "list_settlements": {
        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await settlements.list(context, {
            ...call.arguments,
            limit: String(call.arguments.limit),
          }),
        });
      }

      case "get_settlement": {
        return AssistantToolResultSchema.parse({
          name: call.name,
          result: await settlements.get(
            context,
            call.arguments.settlementId,
          ),
        });
      }
    }
  }

  return { execute };
}

export type AssistantToolsService = ReturnType<
  typeof createAssistantToolsService
>;
