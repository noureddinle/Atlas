import {
  UuidSchema,
  WalletBalanceResponseSchema,
  WalletListResponseSchema,
  walletsContract,
  type WalletBalanceResponse,
  type WalletListResponse,
} from "@software/contract";
import {
  findActiveUserSessionById,
  type DatabaseClient,
} from "@software/db";
import { AppError } from "@software/shared";
import { z } from "zod";
import {
  authorizeMerchantRead,
  requireMerchantActor,
  type AuthContext,
} from "../../middleware/index.js";
import type { WalletsService } from "../wallets/service.js";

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

export type AssistantToolCall = z.infer<
  typeof AssistantToolCallSchema
>;

export type AssistantToolResult =
  | {
      name: "list_wallets";
      result: WalletListResponse;
    }
  | {
      name: "get_wallet_balance";
      result: WalletBalanceResponse;
    };

export interface AssistantToolsOptions {
  /** Existing database connection for fresh authorization checks. */
  db: DatabaseClient;

  /** Construct using the assistant's read-only database connection. */
  wallets: Pick<WalletsService, "list" | "balance">;
}

export function createAssistantToolsService({
  db,
  wallets,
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
      throw new AppError(
        "unauthorized",
        "Authentication failed.",
      );
    }

    const parsed = AssistantToolCallSchema.safeParse(input);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid assistant tool call.",
      );
    }

    const call = parsed.data;
    const operation =
      call.name === "list_wallets" ? "list" : "balance";

    await authorizeMerchantRead(
      db,
      access,
      walletsContract[operation].config.access,
    );

    switch (call.name) {
      case "list_wallets": {
        const result = await wallets.list(context, {
          limit: String(call.arguments.limit),
          ...(call.arguments.cursor === undefined
            ? {}
            : { cursor: call.arguments.cursor }),
        });

        return {
          name: call.name,
          result: WalletListResponseSchema.parse(result),
        };
      }

      case "get_wallet_balance": {
        const result = await wallets.balance(
          context,
          call.arguments.walletId,
        );

        return {
          name: call.name,
          result: WalletBalanceResponseSchema.parse(result),
        };
      }
    }
  }

  return { execute };
}

export type AssistantToolsService = ReturnType<
  typeof createAssistantToolsService
>;