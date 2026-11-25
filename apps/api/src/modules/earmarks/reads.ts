import type {
  EarmarkListResponse,
  EarmarkResponse,
  ListEarmarksQuery,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findEarmarkById,
  findWalletById,
  listEarmarks,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeEarmarkRead } from "./access.js";
import { toEarmarkDto } from "./mappers.js";
import { parseEarmarkQuery, parseEarmarkUuid } from "./validation.js";

export interface EarmarksReadServiceOptions {
  db: DatabaseClient;
}

export function createEarmarksReadService({ db }: EarmarksReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: ListEarmarksQuery,
  ): Promise<EarmarkListResponse> {
    const scope = await authorizeEarmarkRead(db, context, "list");
    const input = parseEarmarkQuery(query);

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
      const cursor = await findEarmarkById(db, {
        ...scope,
        earmark_id: input.cursor,
      });

      if (!cursor || (input.walletId !== undefined && cursor.wallet_id !== input.walletId)) {
        throw new AppError("validation_error", "Invalid earmark cursor.");
      }
    }

    const page = await listEarmarks(db, {
      ...scope,
      limit: input.limit,
      ...(input.walletId === undefined ? {} : { wallet_id: input.walletId }),
      ...(input.archived === undefined ? {} : { archived: input.archived }),
      ...(input.cursor === undefined ? {} : { after_earmark_id: input.cursor }),
    });

    return {
      items: page.items.map(toEarmarkDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    earmarkId: string,
  ): Promise<EarmarkResponse> {
    const scope = await authorizeEarmarkRead(db, context, "get");
    const earmark = await findEarmarkById(db, {
      ...scope,
      earmark_id: parseEarmarkUuid(earmarkId, "Invalid earmark identifier."),
    });

    if (!earmark) throw new AppError("not_found", "Earmark not found.");
    return { earmark: toEarmarkDto(earmark) };
  }

  return { list, get };
}

export type EarmarksReadService = ReturnType<typeof createEarmarksReadService>;