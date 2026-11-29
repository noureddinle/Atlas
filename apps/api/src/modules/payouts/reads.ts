import type { PaginationQuery, PayoutListResponse, PayoutResponse } from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  findPayoutById,
  listMerchantPayouts,
  findPayoutReturnByPayoutId,
  listPayoutReturnsByPayoutIds,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { requireMerchantActor } from "../merchants/access/index.js";
import { authorizePayoutRead } from "./access.js";
import { toPayoutDto } from "./mappers.js";
import { parsePayoutQuery, parsePayoutUuid } from "./validation.js";

export interface PayoutsReadServiceOptions {
  db: DatabaseClient;
}

export function createPayoutsReadService({ db }: PayoutsReadServiceOptions) {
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
      ...(input.cursor === undefined ? {} : { after_payout_id: input.cursor }),
    });

    const payoutReturns = await listPayoutReturnsByPayoutIds(db, {
      ...scope,
      payout_ids: page.items
        .filter((payout) => payout.status === "paid")
        .map((payout) => payout.id),
    });

    const returnsByPayoutId = new Map(
      payoutReturns.map((payoutReturn) => [
        payoutReturn.payout_id,
        payoutReturn,
      ]),
    );

    return {
      items: page.items.map((payout) =>
        toPayoutDto(payout, returnsByPayoutId.get(payout.id) ?? null),
      ),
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
      payout_id: parsePayoutUuid(payoutId, "Invalid payout identifier."),
    });

    if (!payout) {
      throw new AppError("not_found", "Payout not found.");
    }

    const payoutReturn =
      payout.status === "paid"
        ? await findPayoutReturnByPayoutId(db, {
            ...scope,
            payout_id: payout.id,
          })
        : undefined;

    return {
      payout: toPayoutDto(payout, payoutReturn ?? null),
    };
  }

  return { list, get };
}

export type PayoutsReadService = ReturnType<typeof createPayoutsReadService>;

export function createPayoutStreamReadService({ db }: PayoutsReadServiceOptions) {
  const { get } = createPayoutsReadService({ db });

  async function getSnapshot(
    context: AuthContext | null,
    payoutId: string,
    signal: AbortSignal,
  ): Promise<PayoutResponse> {
    signal.throwIfAborted();
    const { principal } = requireMerchantActor(context);
    if (principal.kind === "session") {
      const session = await findActiveUserSessionById(db, principal.user.id, principal.session.id);
      signal.throwIfAborted();
      if (!session) throw new AppError("unauthorized", "Authentication failed.");
    }
    const snapshot = await get(context, payoutId);
    signal.throwIfAborted();
    return snapshot;
  }

  return { getSnapshot };
}

export type PayoutStreamReadService = ReturnType<typeof createPayoutStreamReadService>;
