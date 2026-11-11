import {
  type RefundResponse,
  RefundResponseSchema,
  type RequestRefundBody,
  refundsContract,
} from "@software/contract";
import { cancelRefundRequest, type DatabaseClient, requestRefund } from "@software/db";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeRefundWrite, requireRefundActor } from "./access.js";
import { throwRefundError } from "./errors.js";
import type { RefundDtoMapper } from "./mappers.js";
import { parseRefundRequest, parseRefundUuid } from "./validation.js";

export interface RefundsWriteServiceOptions {
  db: DatabaseClient;
  toDto: RefundDtoMapper;
}

export function createRefundsWriteService({ db, toDto }: RefundsWriteServiceOptions) {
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

  return { request, cancel };
}

export type RefundsWriteService = ReturnType<typeof createRefundsWriteService>;
