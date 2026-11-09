import {
  type LedgerTransactionListResponse,
  type LedgerTransactionResponse,
  MerchantModeParamsSchema,
  type PaginationQuery,
  PaginationQuerySchema,
  SequenceIdSchema,
  UuidSchema,
  type WalletLedgerEntryListResponse,
} from "@software/contract";
import {
  type DatabaseClient,
  findLedgerTransactionById,
  findWalletById,
  findWalletLedgerEntryById,
  type LedgerScope,
  listMerchantLedgerTransactions,
  listWalletLedgerEntries,
  type WalletTarget,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import {
  toLedgerTransactionDto,
  toWalletLedgerEntryDto,
} from "./mappers.js";

const MAX_ENTRY_ID = 9223372036854775807n;

export interface LedgerServiceOptions {
  db: DatabaseClient;
}

function requireScope(
  context: AuthContext | null,
): LedgerScope {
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
  };
}

function requireSessionScope(
  context: AuthContext | null,
): LedgerScope {
  const scope = requireScope(context);

  if (context?.principal.kind !== "session") {
    throw new AppError(
      "forbidden",
      "A user session is required for transaction history.",
    );
  }

  return scope;
}

function parseUuid(
  value: string,
  message: string,
): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

function parsePagination(
  query: PaginationQuery,
): PaginationQuery {
  const parsed = PaginationQuerySchema.safeParse(query);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid pagination parameters.",
    );
  }

  return parsed.data;
}

function parseEntryCursor(value: string): bigint {
  const parsed = SequenceIdSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid ledger entry cursor.",
    );
  }

  const id = BigInt(parsed.data);

  if (id > MAX_ENTRY_ID) {
    throw new AppError(
      "validation_error",
      "Invalid ledger entry cursor.",
    );
  }

  return id;
}

export function createLedgerService({
  db,
}: LedgerServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<LedgerTransactionListResponse> {
    const scope = requireSessionScope(context);
    const parsed = parsePagination(query);

    const cursor =
      parsed.cursor === undefined
        ? undefined
        : parseUuid(
            parsed.cursor,
            "Invalid transaction cursor.",
          );

    if (
      cursor !== undefined &&
      !(await findLedgerTransactionById(db, {
        ...scope,
        transaction_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid transaction cursor.",
      );
    }

    const page = await listMerchantLedgerTransactions(db, {
      ...scope,
      limit: Number(parsed.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_transaction_id: cursor }),
    });

    return {
      items: page.items.map(toLedgerTransactionDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    transactionId: string,
  ): Promise<LedgerTransactionResponse> {
    const scope = requireSessionScope(context);

    const transaction = await findLedgerTransactionById(db, {
      ...scope,
      transaction_id: parseUuid(
        transactionId,
        "Invalid ledger transaction identifier.",
      ),
    });

    if (!transaction) {
      throw new AppError(
        "not_found",
        "Ledger transaction not found.",
      );
    }

    return {
      transaction: toLedgerTransactionDto(transaction),
    };
  }

  async function walletEntries(
    context: AuthContext | null,
    walletId: string,
    query: PaginationQuery,
  ): Promise<WalletLedgerEntryListResponse> {
    const target: WalletTarget = {
      ...requireScope(context),
      wallet_id: parseUuid(
        walletId,
        "Invalid wallet identifier.",
      ),
      currency: "MAD",
    };

    const parsed = parsePagination(query);

    const cursor =
      parsed.cursor === undefined
        ? undefined
        : parseEntryCursor(parsed.cursor);

    if (!(await findWalletById(db, target))) {
      throw new AppError("not_found", "Wallet not found.");
    }

    if (
      cursor !== undefined &&
      !(await findWalletLedgerEntryById(db, {
        ...target,
        entry_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid ledger entry cursor.",
      );
    }

    const page = await listWalletLedgerEntries(db, {
      ...target,
      limit: Number(parsed.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_entry_id: cursor }),
    });

    return {
      items: page.items.map(toWalletLedgerEntryDto),
      nextCursor: page.next_cursor?.toString() ?? null,
    };
  }

  return { list, get, walletEntries };
}

export type LedgerService = ReturnType<
  typeof createLedgerService
>;