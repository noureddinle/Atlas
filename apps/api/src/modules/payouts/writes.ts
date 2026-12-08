import {
  type ChatActionRef,
  type PayoutQuoteQuery,
  type PayoutQuoteResponse,
  type PayoutResponse,
  PayoutResponseSchema,
  payoutsContract,
  type RequestPayoutBody,
} from "@atlas/contract";
import {
  type AuditMetadata,
  cancelPayoutRequest,
  type DatabaseTransaction,
  findAccountRoute,
  findPayoutByIdempotencyKey,
  findPotBalance,
  findRecipientById,
  findWalletBalance,
  findWalletById,
  PayoutError,
  PayoutIdempotencyConflictError,
  type PayoutScope,
  requestPayout,
  withTransaction,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizePayoutWrite, requirePayoutActor } from "./access.js";
import { throwPayoutError } from "./errors.js";
import { appendPayoutEvent } from "./events.js";
import { toPayoutDto } from "./mappers.js";
import type { PayoutsServiceOptions } from "./service.js";
import {
  assertPayoutFee,
  assertPayoutMatchesChatAction,
  parsePayoutQuote,
  parsePayoutRequest,
  parsePayoutUuid,
} from "./validation.js";

export type PayoutsWriteServiceOptions = PayoutsServiceOptions;

export function createPayoutsWriteService({
  db,
  quoteFee,
  enqueueProcessing,
  enqueuePublication,
  getRunAction,
}: PayoutsWriteServiceOptions) {
  async function sourceRoute(
    trx: DatabaseTransaction,
    scope: PayoutScope,
    input: PayoutQuoteQuery,
  ) {
    const route = await findAccountRoute(trx, { ...scope, account_id: input.sourceAccountId });
    if (!route) throw new PayoutError("source_account_not_found");
    const wallet = await findWalletById(trx, {
      ...scope,
      wallet_id: route.wallet_id,
      currency: input.currency,
    });
    if (wallet?.status !== "active" || wallet.payment_provider_id === null)
      throw new PayoutError("wallet_not_eligible");
    const recipient = await findRecipientById(trx, {
      ...scope,
      recipient_id: input.recipientId,
    });
    if (!recipient) throw new PayoutError("recipient_not_found");
    if (recipient.recipient_status !== "active") throw new PayoutError("recipient_not_eligible");
    return route;
  }

  async function currentFee(
    trx: DatabaseTransaction,
    scope: PayoutScope,
    input: PayoutQuoteQuery,
  ): Promise<bigint> {
    const amount = BigInt(input.amountMinor);
    const fee = await quoteFee(trx, {
      ...scope,
      source_account_id: input.sourceAccountId,
      recipient_id: input.recipientId,
      amount_minor: amount,
      currency: input.currency,
    });
    assertPayoutFee(amount, fee);
    return fee;
  }

  async function quote(
    context: AuthContext | null,
    query: PayoutQuoteQuery,
  ): Promise<PayoutQuoteResponse> {
    const access = requirePayoutActor(context);
    const input = parsePayoutQuote(query);

    try {
      return await withTransaction(db, async (trx) => {
        await authorizePayoutWrite(trx, access, "quote");

        const route = await sourceRoute(trx, access.scope, input);
        const fee = await currentFee(trx, access.scope, input);

        let earmarked = 0n;
        let free: bigint;
        let overallocated = false;

        if (route.pot_id === null) {
          const balance = await findWalletBalance(trx, {
            ...access.scope,
            wallet_id: route.wallet_id,
            currency: input.currency,
          });
          if (!balance) throw new PayoutError("account_configuration");
          earmarked = balance.earmarked_minor;
          free = balance.free_to_pay_out_minor;
          overallocated = balance.earmarks_overallocated;
        } else {
          const balance = await findPotBalance(trx, { ...access.scope, pot_id: route.pot_id });
          if (!balance) throw new PayoutError("account_configuration");
          free = balance.available_minor;
        }

        return {
          quote: {
            amountMinor: input.amountMinor,
            feeMinor: fee.toString(),
            totalMinor: (BigInt(input.amountMinor) + fee).toString(),
            currency: input.currency,
            earmarkedMinor: earmarked.toString(),
            freeToPayOutMinor: free.toString(),
            earmarksOverallocated: overallocated,
          },
        };
      });
    } catch (error) {
      throwPayoutError(error);
    }
  }

  async function request(
    context: AuthContext | null,
    body: RequestPayoutBody,
    key: string,
    chatAction?: ChatActionRef,
  ): Promise<PayoutResponse> {
    const access = requirePayoutActor(context);
    const { scope, actor } = access;
    const input = parsePayoutRequest(body);
    const route = payoutsContract.request;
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
      return await executeIdempotently<PayoutResponse>({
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
        responseSchema: PayoutResponseSchema,
        authorize: (trx) => authorizePayoutWrite(trx, access, "request"),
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
            assertPayoutMatchesChatAction(stored.action, input);
            auditChatAction = {
              chat_run_id: stored.chatRunId,
              action_index: stored.actionIndex,
            };
          }

          const previous = await findPayoutByIdempotencyKey(trx, {
            ...scope,
            idempotency_key: key,
          });

          if (!previous) await sourceRoute(trx, scope, input);

          const fee = previous?.fee_minor ?? (await currentFee(trx, scope, input));
          assertPayoutFee(BigInt(input.amountMinor), fee);

          if (fee !== BigInt(input.expectedFeeMinor ?? "0")) {
            if (previous) throw new PayoutIdempotencyConflictError();
            throw new AppError("conflict", "Confirm the current payout fee using a new quote.");
          }

          const result = await requestPayout(trx, {
            ...scope,
            actor,
            source_account_id: input.sourceAccountId,
            recipient_id: input.recipientId,
            currency: input.currency,
            amount_minor: BigInt(input.amountMinor),
            fee_minor: fee,
            release_earmarks: input.releaseEarmarks === true,
            idempotency_key: key,
            ...(auditChatAction === undefined ? {} : { chat_action: auditChatAction }),
          });

          const payout = toPayoutDto(result.payout);
          if (!result.replayed) {
            await appendPayoutEvent(trx, payout);
            await enqueueProcessing(trx, { ...scope, payout_id: result.payout.id });
            await enqueuePublication(trx);
          }

          return { payout };
        },
      });
    } catch (error) {
      throwPayoutError(error);
    }
  }

  async function cancel(
    context: AuthContext | null,
    payoutId: string,
    key: string,
  ): Promise<PayoutResponse> {
    const access = requirePayoutActor(context);
    const { scope, actor } = access;
    const id = parsePayoutUuid(payoutId, "Invalid payout identifier.");
    const route = payoutsContract.cancel;
    try {
      return await executeIdempotently<PayoutResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id).replace(":payoutId", id),
        body: {},
        responseCode: 200,
        responseSchema: PayoutResponseSchema,
        authorize: (trx) => authorizePayoutWrite(trx, access, "cancel"),
        execute: async (trx) => {
          const result = await cancelPayoutRequest(trx, { ...scope, actor, payout_id: id });
          const payout = toPayoutDto(result.payout);
          if (!result.replayed) {
            await appendPayoutEvent(trx, payout);
            await enqueuePublication(trx);
          }
          return { payout };
        },
      });
    } catch (error) {
      throwPayoutError(error);
    }
  }

  return { quote, request, cancel };
}

export type PayoutsWriteService = ReturnType<typeof createPayoutsWriteService>;
