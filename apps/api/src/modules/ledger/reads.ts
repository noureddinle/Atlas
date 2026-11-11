import type {
  LedgerTransactionListResponse,
  LedgerTransactionResponse,
  PaginationQuery,
  WalletLedgerEntryListResponse,
} from "@software/contract";
import {
  type DatabaseClient,
  findLedgerTransactionById,
  findWalletById,
  findWalletLedgerEntryById,
  listMerchantLedgerTransactions,
  listWalletLedgerEntries,
  type WalletTarget,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireScope, requireSessionScope } from "./access.js";
import { toLedgerTransactionDto, toWalletLedgerEntryDto } from "./mappers.js";
import { parseEntryCursor, parsePagination, parseUuid } from "./validation.js";

export interface LedgerReadServiceOptions {
  db: DatabaseClient;
}

export function createLedgerReadService({ db }: LedgerReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<LedgerTransactionListResponse> {
    const scope = requireSessionScope(context);
    const parsed = parsePagination(query);

    const cursor =
      parsed.cursor === undefined
        ? undefined
        : parseUuid(parsed.cursor, "Invalid transaction cursor.");

    if (
      cursor !== undefined &&
      !(await findLedgerTransactionById(db, {
        ...scope,
        transaction_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid transaction cursor.");
    }

    const page = await listMerchantLedgerTransactions(db, {
      ...scope,
      limit: Number(parsed.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_transaction_id: cursor }),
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
      transaction_id: parseUuid(transactionId, "Invalid ledger transaction identifier."),
    });

    if (!transaction) {
      throw new AppError("not_found", "Ledger transaction not found.");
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
      wallet_id: parseUuid(walletId, "Invalid wallet identifier."),
      currency: "MAD",
    };

    const parsed = parsePagination(query);

    const cursor = parsed.cursor === undefined ? undefined : parseEntryCursor(parsed.cursor);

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
      throw new AppError("validation_error", "Invalid ledger entry cursor.");
    }

    const page = await listWalletLedgerEntries(db, {
      ...target,
      limit: Number(parsed.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_entry_id: cursor }),
    });

    return {
      items: page.items.map(toWalletLedgerEntryDto),
      nextCursor: page.next_cursor?.toString() ?? null,
    };
  }

  return { list, get, walletEntries };
}

export type LedgerReadService = ReturnType<typeof createLedgerReadService>;
