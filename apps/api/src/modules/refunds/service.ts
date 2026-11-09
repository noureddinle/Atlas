import {
  type ListRefundsQuery,
  type Refund as RefundDto,
  type RefundListResponse,
  type RefundResponse,
  RefundResponseSchema,
  type RequestRefundBody,
  refundsContract,
} from "@software/contract";
import {
  cancelRefundRequest,
  type DatabaseClient,
  findPaymentById,
  findRefundById,
  listMerchantRefunds,
  type Refund,
  type RefundScope,
  requestRefund,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeRefundRead, authorizeRefundWrite, requireRefundActor } from "./access.js";
import { throwRefundError } from "./errors.js";
import { toRefundDto } from "./mappers.js";
import { parseRefundQuery, parseRefundRequest, parseRefundUuid } from "./validation.js";

export interface RefundsServiceOptions {
  db: DatabaseClient;
}

export function createRefundsService({ db }: RefundsServiceOptions) {
  async function toDto(
    refund: Refund,
    scope: RefundScope,
    client: DatabaseClient = db,
  ): Promise<RefundDto> {
    if (
      (refund.merchant_id !== null && refund.merchant_id !== scope.merchant_id) ||
      (refund.mode !== null && refund.mode !== scope.mode)
    ) {
      throw new AppError("not_found", "Refund not found.");
    }
    // Historical rows may omit currency. Read it from the scoped owning payment.
    const currency =
      refund.currency ??
      (await findPaymentById(client, { ...scope, payment_id: refund.payment_id }))?.currency;
    if (currency === undefined) throw new AppError("not_found", "Refund payment not found.");
    return toRefundDto(refund, { ...scope, currency });
  }

  async function request(
    context: AuthContext | null,
    body: RequestRefundBody,
    key: string,
  ): Promise<RefundResponse> {
    const access = requireRefundActor(context);
    const { scope, actor } = access;
    const input = parseRefundRequest(body);
    const route = refundsContract.request;
    try {
      return await executeIdempotently<RefundResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id).replace(":mode", scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: RefundResponseSchema,
        authorize: (trx) => authorizeRefundWrite(trx, access, "request"),
        execute: async (trx) => {
          const result = await requestRefund(trx, {
            ...scope,
            actor,
            payment_id: input.paymentId,
            amount_minor: BigInt(input.amountMinor),
            currency: input.currency,
            reason_code: input.reason,
            idempotency_key: key,
          });
          return { refund: await toDto(result.refund, scope, trx) };
        },
      });
    } catch (error) {
      throwRefundError(error);
    }
  }

  async function cancel(
    context: AuthContext | null,
    refundId: string,
    key: string,
  ): Promise<RefundResponse> {
    const access = requireRefundActor(context);
    const { scope, actor } = access;
    const id = parseRefundUuid(refundId, "Invalid refund identifier.");
    const route = refundsContract.cancel;
    try {
      return await executeIdempotently<RefundResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":mode", scope.mode)
          .replace(":refundId", id),
        body: {},
        responseCode: 200,
        responseSchema: RefundResponseSchema,
        authorize: (trx) => authorizeRefundWrite(trx, access, "cancel"),
        execute: async (trx) => {
          const result = await cancelRefundRequest(trx, { ...scope, actor, refund_id: id });
          return { refund: await toDto(result.refund, scope, trx) };
        },
      });
    } catch (error) {
      throwRefundError(error);
    }
  }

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
  return { request, list, get, cancel };
}

export type RefundsService = ReturnType<typeof createRefundsService>;
