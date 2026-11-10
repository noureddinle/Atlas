import type {
  PaginationQuery,
  PayoutListResponse,
  PayoutResponse,
} from "@software/contract";
import {
  findPayoutById,
  listMerchantPayouts,
  type DatabaseClient,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { authorizePayoutRead } from "./access.js";
import { toPayoutDto } from "./mappers.js";
import { parsePayoutQuery, parsePayoutUuid } from "./validation.js";

export interface PayoutsReadServiceOptions {
  db: DatabaseClient;
}

export function createPayoutsReadService({
  db,
}: PayoutsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<PayoutListResponse> {
    const scope = await authorizePayoutRead(db, context, "list");
    const input = parsePayoutQuery(query);

    if (
      input.cursor !== undefined &&
      !(await findPayoutById(db, {
        ...scope,
        payout_id: input.cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid payout cursor.");
    }

    const page = await listMerchantPayouts(db, {
      ...scope,
      limit: input.limit,
      ...(input.cursor === undefined
        ? {}
        : { after_payout_id: input.cursor }),
    });

    return {
      items: page.items.map(toPayoutDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    payoutId: string,
  ): Promise<PayoutResponse> {
    const scope = await authorizePayoutRead(db, context, "get");

    const payout = await findPayoutById(db, {
      ...scope,
      payout_id: parsePayoutUuid(
        payoutId,
        "Invalid payout identifier.",
      ),
    });

    if (!payout) {
      throw new AppError("not_found", "Payout not found.");
    }

    return { payout: toPayoutDto(payout) };
  }

  return { list, get };
}

export type PayoutsReadService = ReturnType<
  typeof createPayoutsReadService
>;