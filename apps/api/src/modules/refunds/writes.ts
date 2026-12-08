import {
  type ChatActionRef,
  type RefundResponse,
  RefundResponseSchema,
  type RequestRefundBody,
  refundsContract,
} from "@atlas/contract";
import {
  type AuditMetadata,
  cancelRefundRequest,
  type DatabaseClient,
  type DatabaseTransaction,
  type RefundTarget,
  requestRefund,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import type { ChatReadService } from "../chat/reads.js";
import { authorizeRefundWrite, requireRefundActor } from "./access.js";
import { throwRefundError } from "./errors.js";
import { appendRefundEvent } from "./events.js";
import type { RefundDtoMapper } from "./mappers.js";
import {
  assertRefundMatchesChatAction,
  parseRefundRequest,
  parseRefundUuid,
} from "./validation.js";

export interface RefundsWriteServiceOptions {
  db: DatabaseClient;
  toDto: RefundDtoMapper;
  enqueueProcessing(trx: DatabaseTransaction, target: RefundTarget): Promise<void>;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
  getRunAction?: ChatReadService["getRunAction"];
}

export function createRefundsWriteService({
  db,
  toDto,
  enqueueProcessing,
  enqueuePublication,
  getRunAction,
}: RefundsWriteServiceOptions) {
  async function request(
    context: AuthContext | null,
    body: RequestRefundBody,
    key: string,
    chatAction?: ChatActionRef,
  ): Promise<RefundResponse> {
    const access = requireRefundActor(context);
    const { scope, actor } = access;
    const input = parseRefundRequest(body);
    const route = refundsContract.request;
    let confirmation: { ref: ChatActionRef; userId: string } | undefined;

    if (chatAction !== undefined) {
      if (access.principal.kind !== "session") {
        throw new AppError("forbidden", "A merchant user session is required.");
      }

      confirmation = {
        ref: { chatRunId: chatAction.chatRunId.toLowerCase(), actionIndex: chatAction.actionIndex },
        userId: access.principal.user.id,
      };
    }

    try {
      return await executeIdempotently<RefundResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id),
        body:
          confirmation === undefined
            ? input
            : { ...input, chatAction: confirmation.ref, approvedBy: confirmation.userId },
        responseCode: 201,
        responseSchema: RefundResponseSchema,
        authorize: (trx) => authorizeRefundWrite(trx, access, "request"),
        execute: async (trx) => {
          let auditChatAction: AuditMetadata["chat_action"];

          if (confirmation !== undefined) {
            if (!getRunAction) {
              throw new AppError(
                "service_unavailable",
                "Chat proposal verification is unavailable.",
              );
            }

            const stored = await getRunAction(context, confirmation.ref, trx);
            assertRefundMatchesChatAction(stored.action, input);
            auditChatAction = {
              chat_run_id: stored.chatRunId,
              action_index: stored.actionIndex,
            };
          }

          const result = await requestRefund(trx, {
            ...scope,
            actor,
            payment_id: input.paymentId,
            amount_minor: BigInt(input.amountMinor),
            currency: input.currency,
            reason_code: input.reason,
            idempotency_key: key,
            ...(auditChatAction === undefined ? {} : { chat_action: auditChatAction }),
          });
          const refund = await toDto(result.refund, scope, trx);
          if (!result.replayed) {
            await appendRefundEvent(trx, refund);
            await enqueueProcessing(trx, { ...scope, refund_id: result.refund.id });
            await enqueuePublication(trx);
          }
          return { refund };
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
        path: route.url.replace(":merchantId", scope.merchant_id).replace(":refundId", id),
        body: {},
        responseCode: 200,
        responseSchema: RefundResponseSchema,
        authorize: (trx) => authorizeRefundWrite(trx, access, "cancel"),
        execute: async (trx) => {
          const result = await cancelRefundRequest(trx, { ...scope, actor, refund_id: id });
          const refund = await toDto(result.refund, scope, trx);
          if (!result.replayed) {
            await appendRefundEvent(trx, refund);
            await enqueuePublication(trx);
          }
          return { refund };
        },
      });
    } catch (error) {
      throwRefundError(error);
    }
  }

  return { request, cancel };
}

export type RefundsWriteService = ReturnType<typeof createRefundsWriteService>;
