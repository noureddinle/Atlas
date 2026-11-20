import type { ListRefundsQuery, RefundListResponse, RefundResponse } from "@atlas/contract";
import {
  type DatabaseClient,
  findActiveUserSessionById,
  findPaymentById,
  findRefundById,
  listMerchantRefunds,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { requireMerchantActor } from "../merchants/access/index.js";
import { authorizeRefundRead } from "./access.js";
import type { RefundDtoMapper } from "./mappers.js";
import { parseRefundQuery, parseRefundUuid } from "./validation.js";

export interface RefundsReadServiceOptions {
  db: DatabaseClient;
  toDto: RefundDtoMapper;
}

export function createRefundsReadService({ db, toDto }: RefundsReadServiceOptions) {
  async function get(context: AuthContext | null, refundId: string): Promise<RefundResponse> {
    const scope = await authorizeRefundRead(db, context, "get");
    const refund = await findRefundById(db, {
      ...scope,
      refund_id: parseRefundUuid(refundId, "Invalid refund identifier."),
    });
    if (!refund) throw new AppError("not_found", "Refund not found.");
    return { refund: await toDto(refund, scope) };
  }

  async function list(
    context: AuthContext | null,
    query: ListRefundsQuery,
  ): Promise<RefundListResponse> {
    const scope = await authorizeRefundRead(db, context, "list");
    const input = parseRefundQuery(query);
    if (
      input.paymentId !== undefined &&
      !(await findPaymentById(db, { ...scope, payment_id: input.paymentId }))
    ) {
      throw new AppError("not_found", "Payment not found.");
    }
    if (input.cursor !== undefined) {
      const cursor = await findRefundById(db, { ...scope, refund_id: input.cursor });
      if (!cursor || (input.paymentId !== undefined && cursor.payment_id !== input.paymentId)) {
        throw new AppError("validation_error", "Invalid refund cursor.");
      }
    }
    const page = await listMerchantRefunds(db, {
      ...scope,
      limit: input.limit,
      ...(input.cursor === undefined ? {} : { after_refund_id: input.cursor }),
      ...(input.paymentId === undefined ? {} : { payment_id: input.paymentId }),
    });
    return {
      items: await Promise.all(page.items.map((refund) => toDto(refund, scope))),
      nextCursor: page.next_cursor,
    };
  }

  return { list, get };
}

export type RefundsReadService = ReturnType<typeof createRefundsReadService>;

export function createRefundStreamReadService(options: RefundsReadServiceOptions) {
  const { db } = options;
  const { get } = createRefundsReadService(options);

  async function getSnapshot(
    context: AuthContext | null,
    refundId: string,
    signal: AbortSignal,
  ): Promise<RefundResponse> {
    signal.throwIfAborted();
    const { principal } = requireMerchantActor(context);
    if (principal.kind === "session") {
      const session = await findActiveUserSessionById(db, principal.user.id, principal.session.id);
      signal.throwIfAborted();
      if (!session) throw new AppError("unauthorized", "Authentication failed.");
    }
    const snapshot = await get(context, refundId);
    signal.throwIfAborted();
    return snapshot;
  }

  return { getSnapshot };
}

export type RefundStreamReadService = ReturnType<typeof createRefundStreamReadService>;
