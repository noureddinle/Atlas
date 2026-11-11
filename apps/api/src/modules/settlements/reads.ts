import type {
  PaginationQuery,
  SettlementLineListResponse,
  SettlementListResponse,
  SettlementResponse,
} from "@software/contract";
import {
  type DatabaseClient,
  findSettlementById,
  listMerchantSettlements,
  listSettlementLines,
  type Settlement,
  type SettlementTarget,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireSettlementScope } from "./access.js";
import { toSettlementDto, toSettlementLineDto } from "./mappers.js";
import {
  parseSettlementLineCursor,
  parseSettlementQuery,
  parseSettlementUuid,
} from "./validation.js";

export interface SettlementsReadServiceOptions {
  db: DatabaseClient;
}

export function createSettlementsReadService({ db }: SettlementsReadServiceOptions) {
  async function loadSettlement(target: SettlementTarget): Promise<Settlement> {
    const settlement = await findSettlementById(db, target);
    if (!settlement) throw new AppError("not_found", "Settlement not found.");
    return settlement;
  }

  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<SettlementListResponse> {
    const scope = await requireSettlementScope(db, context, "list");
    const input = parseSettlementQuery(query);
    const cursor =
      input.cursor === undefined
        ? undefined
        : parseSettlementUuid(input.cursor, "Invalid settlement cursor.");
    if (
      cursor !== undefined &&
      !(await findSettlementById(db, { ...scope, settlement_id: cursor }))
    ) {
      throw new AppError("validation_error", "Invalid settlement cursor.");
    }
    const page = await listMerchantSettlements(db, {
      ...scope,
      limit: input.limit,
      ...(cursor === undefined ? {} : { after_settlement_id: cursor }),
    });
    return { items: page.items.map(toSettlementDto), nextCursor: page.next_cursor };
  }

  async function get(
    context: AuthContext | null,
    settlementId: string,
  ): Promise<SettlementResponse> {
    const scope = await requireSettlementScope(db, context, "get");
    const settlement = await loadSettlement({
      ...scope,
      settlement_id: parseSettlementUuid(settlementId, "Invalid settlement identifier."),
    });
    return { settlement: toSettlementDto(settlement) };
  }

  async function lines(
    context: AuthContext | null,
    settlementId: string,
    query: PaginationQuery,
  ): Promise<SettlementLineListResponse> {
    const scope = await requireSettlementScope(db, context, "lines");
    const target: SettlementTarget = {
      ...scope,
      settlement_id: parseSettlementUuid(settlementId, "Invalid settlement identifier."),
    };
    const input = parseSettlementQuery(query);
    const cursor = input.cursor === undefined ? undefined : parseSettlementLineCursor(input.cursor);
    await loadSettlement(target);
    // Confirmed batches are immutable and capped at 50 lines. Preserve repository
    // payment ordering; a line ID is a bookmark, not a numeric ordering predicate.
    const rows = await listSettlementLines(db, target);
    const index = cursor === undefined ? -1 : rows.findIndex((line) => line.id === cursor);
    if (cursor !== undefined && index < 0)
      throw new AppError("validation_error", "Invalid settlement line cursor.");
    const start = index + 1;
    const items = rows.slice(start, start + input.limit);
    return {
      items: items.map(toSettlementLineDto),
      nextCursor: start + items.length < rows.length ? (items.at(-1)?.id.toString() ?? null) : null,
    };
  }

  return { list, get, lines };
}

export type SettlementsReadService = ReturnType<typeof createSettlementsReadService>;
