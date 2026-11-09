import {
  MerchantModeParamsSchema,
  type PaginationQuery,
  PaginationQuerySchema,
  UuidSchema,
  type WalletBalanceResponse,
  type WalletLimitsResponse,
  type WalletListResponse,
  type WalletResponse,
} from "@software/contract";
import {
  type DatabaseClient,
  findWalletBalance,
  findWalletById,
  findWalletTierLimits,
  listMerchantWallets,
  type Wallet,
  type WalletScope,
  type WalletTarget,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import {
  toWalletBalanceDto,
  toWalletDto,
  toWalletLimitsDto,
} from "./mappers.js";

export interface WalletsServiceOptions {
  db: DatabaseClient;
}

function requireScope(
  context: AuthContext | null,
): WalletScope {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  if (
    !context.merchant ||
    context.principal.kind === "checkout_token"
  ) {
    throw new AppError(
      "forbidden",
      "Merchant access is required.",
    );
  }

  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: context.merchant.merchantId,
    mode: context.merchant.mode,
  });

  if (!parsed.success) {
    throw new AppError(
      "forbidden",
      "Merchant and mode access is required.",
    );
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    currency: "MAD",
  };
}

function parseWalletId(
  value: string,
  message: string,
): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

function walletTarget(
  context: AuthContext | null,
  walletId: string,
): WalletTarget {
  return {
    ...requireScope(context),
    wallet_id: parseWalletId(
      walletId,
      "Invalid wallet identifier.",
    ),
  };
}

export function createWalletsService({
  db,
}: WalletsServiceOptions) {
  async function loadWallet(
    target: WalletTarget,
  ): Promise<Wallet> {
    const wallet = await findWalletById(db, target);

    if (!wallet) {
      throw new AppError("not_found", "Wallet not found.");
    }

    return wallet;
  }

  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<WalletListResponse> {
    const scope = requireScope(context);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid pagination parameters.",
      );
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : parseWalletId(
            parsed.data.cursor,
            "Invalid wallet cursor.",
          );

    if (
      cursor !== undefined &&
      !(await findWalletById(db, {
        ...scope,
        wallet_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid wallet cursor.",
      );
    }

    const page = await listMerchantWallets(db, {
      merchant_id: scope.merchant_id,
      mode: scope.mode,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_wallet_id: cursor }),
    });

    return {
      items: page.items.map(toWalletDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    walletId: string,
  ): Promise<WalletResponse> {
    const wallet = await loadWallet(
      walletTarget(context, walletId),
    );

    return { wallet: toWalletDto(wallet) };
  }

  async function balance(
    context: AuthContext | null,
    walletId: string,
  ): Promise<WalletBalanceResponse> {
    const wallet = await findWalletBalance(
      db,
      walletTarget(context, walletId),
    );

    if (!wallet) {
      throw new AppError("not_found", "Wallet not found.");
    }

    return {
      wallet: toWalletDto(wallet),
      balance: toWalletBalanceDto(wallet),
    };
  }

  async function limits(
    context: AuthContext | null,
    walletId: string,
  ): Promise<WalletLimitsResponse> {
    const wallet = await loadWallet(
      walletTarget(context, walletId),
    );

    const limits = await findWalletTierLimits(
      db,
      wallet.tier,
    );

    if (!limits) {
      throw new AppError(
        "service_unavailable",
        "Wallet limits are unavailable.",
      );
    }

    return { limits: toWalletLimitsDto(limits) };
  }

  return { list, get, balance, limits };
}

export type WalletsService = ReturnType<
  typeof createWalletsService
>;