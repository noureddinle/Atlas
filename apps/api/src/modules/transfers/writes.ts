import {
  type ChatActionRef,
  type CreateTransferBody,
  type TransferResponse,
  TransferResponseSchema,
  transfersContract,
} from "@atlas/contract";
import {
  type AuditMetadata,
  cancelPotTransferRequest,
  type DatabaseClient,
  requestPotTransfer,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import type { ChatReadService } from "../chat/index.js";
import { authorizeTransferWrite, requireTransferActor } from "./access.js";
import { throwTransferError } from "./errors.js";
import { toTransferDto } from "./mappers.js";
import { type EnqueueTransferProcessing, transferJobTarget } from "./processing.js";
import {
  assertTransferMatchesChatAction,
  parseCreateTransfer,
  parseTransferUuid,
} from "./validation.js";

export interface TransfersWriteServiceOptions {
  db: DatabaseClient;
  enqueueProcessing: EnqueueTransferProcessing;
  getRunAction?: ChatReadService["getRunAction"];
}

export function createTransfersWriteService({
  db,
  enqueueProcessing,
  getRunAction,
}: TransfersWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateTransferBody,
    key: string,
    chatAction?: ChatActionRef,
  ): Promise<TransferResponse> {
    const access = requireTransferActor(context);
    const input = parseCreateTransfer(body);
    const ref =
      chatAction === undefined
        ? undefined
        : { chatRunId: chatAction.chatRunId.toLowerCase(), actionIndex: chatAction.actionIndex };
    const route = transfersContract.create;

    try {
      return await executeIdempotently<TransferResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", access.scope.merchant_id),
        body: ref === undefined ? input : { ...input, chatAction: ref },
        responseCode: 201,
        responseSchema: TransferResponseSchema,
        authorize: (trx) => authorizeTransferWrite(trx, access, "create"),
        execute: async (trx) => {
          let auditChatAction: AuditMetadata["chat_action"];

          if (ref !== undefined) {
            if (!getRunAction) {
              throw new AppError(
                "service_unavailable",
                "Chat proposal verification is unavailable.",
              );
            }

            const stored = await getRunAction(context, ref, trx);
            assertTransferMatchesChatAction(stored.action, input);

            auditChatAction = {
              chat_run_id: stored.chatRunId,
              action_index: stored.actionIndex,
            };
          }

          // The reservation, audit entry, and processing wakeup commit together.
          const result = await requestPotTransfer(trx, {
            ...access.scope,
            actor: access.actor,
            source_account_id: input.sourceAccountId,
            destination_account_id: input.destinationAccountId,
            amount_minor: BigInt(input.amountMinor),
            idempotency_key: key,
            ...(auditChatAction === undefined ? {} : { chat_action: auditChatAction }),
          });

          if (!result.replayed) {
            await enqueueProcessing(trx, transferJobTarget(result.transfer));
          }

          return { transfer: toTransferDto(result.transfer) };
        },
      });
    } catch (error) {
      throwTransferError(error);
    }
  }

  async function cancel(
    context: AuthContext | null,
    transferId: string,
    key: string,
  ): Promise<TransferResponse> {
    const access = requireTransferActor(context);
    const target = {
      ...access.scope,
      pot_transfer_id: parseTransferUuid(transferId, "Invalid transfer identifier."),
    };
    const route = transfersContract.cancel;

    try {
      return await executeIdempotently<TransferResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":transferId", target.pot_transfer_id),
        body: {},
        responseCode: 200,
        responseSchema: TransferResponseSchema,
        authorize: (trx) => authorizeTransferWrite(trx, access, "cancel"),
        execute: async (trx) => {
          const result = await cancelPotTransferRequest(trx, { ...target, actor: access.actor });
          return { transfer: toTransferDto(result.transfer) };
        },
      });
    } catch (error) {
      throwTransferError(error);
    }
  }

  return { create, cancel };
}
