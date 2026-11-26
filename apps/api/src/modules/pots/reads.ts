import type {
  ListPotsQuery,
  ListPotTransfersQuery,
  PotBalanceResponse,
  PotListResponse,
  PotResponse,
  PotTransferListResponse,
  PotTransferResponse,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findPotBalance,
  findPotById,
  findPotTransferById,
  findWalletById,
  listPots,
  listPotTransfers,
  type PotTarget,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizePotRead } from "./access.js";
import { throwPotError } from "./errors.js";
import {
  toPotBalanceDto,
  toPotDto,
  toPotTransferDto,
} from "./mappers.js";
import {
  parsePotQuery,
  parsePotTransferQuery,
  parsePotUuid,
} from "./validation.js";

export interface PotsReadServiceOptions {
  db: DatabaseClient;
}

export function createPotsReadService({ db }: PotsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: ListPotsQuery,
  ): Promise<PotListResponse> {
    const scope = await authorizePotRead(db, context, "list");
    const input = parsePotQuery(query);

    if (
      input.walletId !== undefined &&
      !(await findWalletById(db, {
        ...scope,
        wallet_id: input.walletId,
        currency: "MAD",
      }))
    ) {
      throw new AppError("not_found", "Wallet not found.");
    }

    if (input.cursor !== undefined) {
      const cursor = await findPotById(db, {
        ...scope,
        pot_id: input.cursor,
      });

      if (
        !cursor ||
        (input.walletId !== undefined && cursor.wallet_id !== input.walletId)
      ) {
        throw new AppError("validation_error", "Invalid pot cursor.");
      }
    }

    const page = await listPots(db, {
      ...scope,
      limit: input.limit,
      ...(input.walletId === undefined ? {} : { wallet_id: input.walletId }),
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.cursor === undefined ? {} : { after_pot_id: input.cursor }),
    });

    return {
      items: page.items.map(toPotDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    potId: string,
  ): Promise<PotResponse> {
    const scope = await authorizePotRead(db, context, "get");
    const pot = await findPotById(db, {
      ...scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
    });

    if (!pot) throw new AppError("not_found", "Pot not found.");

    return { pot: toPotDto(pot) };
  }

  async function balance(
    context: AuthContext | null,
    potId: string,
  ): Promise<PotBalanceResponse> {
    const scope = await authorizePotRead(db, context, "balance");
    const target: PotTarget = {
      ...scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
    };

    try {
      const snapshot = await findPotBalance(db, target);
      if (!snapshot) throw new AppError("not_found", "Pot not found.");

      return {
        pot: toPotDto(snapshot),
        balance: toPotBalanceDto(snapshot),
      };
    } catch (error) {
      throwPotError(error);
    }
  }

  async function listTransfers(
    context: AuthContext | null,
    potId: string,
    query: ListPotTransfersQuery,
  ): Promise<PotTransferListResponse> {
    const scope = await authorizePotRead(db, context, "listTransfers");
    const target: PotTarget = {
      ...scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
    };
    const input = parsePotTransferQuery(query);

    if (!(await findPotById(db, target))) {
      throw new AppError("not_found", "Pot not found.");
    }

    if (
      input.cursor !== undefined &&
      !(await findPotTransferById(db, {
        ...target,
        pot_transfer_id: input.cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid pot transfer cursor.");
    }

    const page = await listPotTransfers(db, {
      ...target,
      limit: input.limit,
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.direction === undefined ? {} : { direction: input.direction }),
      ...(input.cursor === undefined
        ? {}
        : { after_pot_transfer_id: input.cursor }),
    });

    return {
      items: page.items.map(toPotTransferDto),
      nextCursor: page.next_cursor,
    };
  }

  async function getTransfer(
    context: AuthContext | null,
    potId: string,
    transferId: string,
  ): Promise<PotTransferResponse> {
    const scope = await authorizePotRead(db, context, "getTransfer");
    const transfer = await findPotTransferById(db, {
      ...scope,
      pot_id: parsePotUuid(potId, "Invalid pot identifier."),
      pot_transfer_id: parsePotUuid(
        transferId,
        "Invalid pot transfer identifier.",
      ),
    });

    if (!transfer) throw new AppError("not_found", "Pot transfer not found.");

    return { transfer: toPotTransferDto(transfer) };
  }

  return { list, get, balance, listTransfers, getTransfer };
}

export type PotsReadService = ReturnType<typeof createPotsReadService>;