import {
  type PayoutQuoteQuery,
  type PayoutQuoteResponse,
  type PayoutResponse,
  PayoutResponseSchema,
  payoutsContract,
  type RequestPayoutBody,
} from "@atlas/contract";
import {
  cancelPayoutRequest,
  type DatabaseTransaction,
  findEligibleAccountForPayout,
  findPayoutByIdempotencyKey,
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
}: PayoutsWriteServiceOptions) {
  async function currentFee(
    trx: DatabaseTransaction,
    scope: PayoutScope,
    input: PayoutQuoteQuery,
  ): Promise<bigint> {
    const wallet = await findWalletById(trx, {
      ...scope,
      wallet_id: input.walletId,
      currency: input.currency,
    });
    if (wallet?.status !== "active" || wallet.payment_provider_id === null)
      throw new PayoutError("wallet_not_eligible");
    const bank = await findEligibleAccountForPayout(trx, {
      ...scope,
      payment_provider_id: wallet.payment_provider_id,
      account_id: input.accountId,
    });
    if (!bank) throw new PayoutError("account_not_eligible");
    const amount = BigInt(input.amountMinor);
    const fee = await quoteFee(trx, {
      ...scope,
      wallet_id: wallet.id,
      account_id: bank.id,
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

        const fee = await currentFee(trx, access.scope, input);
        const balance = await findWalletBalance(trx, {
          ...access.scope,
          wallet_id: input.walletId,
          currency: input.currency,
        });

        if (!balance) throw new PayoutError("account_configuration");

        return {
          quote: {
            amountMinor: input.amountMinor,
            feeMinor: fee.toString(),
            totalMinor: (BigInt(input.amountMinor) + fee).toString(),
            currency: input.currency,
            earmarkedMinor: balance.earmarked_minor.toString(),
            freeToPayOutMinor: balance.free_to_pay_out_minor.toString(),
            earmarksOverallocated: balance.earmarks_overallocated,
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
  ): Promise<PayoutResponse> {
    const access = requirePayoutActor(context);
    const { scope, actor } = access;
    const input = parsePayoutRequest(body);
    const route = payoutsContract.request;
    try {
      return await executeIdempotently<PayoutResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: PayoutResponseSchema,
        authorize: (trx) => authorizePayoutWrite(trx, access, "request"),
        execute: async (trx) => {
          const previous = await findPayoutByIdempotencyKey(trx, {
            ...scope,
            idempotency_key: key,
          });
          const fee = previous?.fee_minor ?? (await currentFee(trx, scope, input));
          assertPayoutFee(BigInt(input.amountMinor), fee);
          if (fee !== BigInt(input.expectedFeeMinor ?? "0")) {
            if (previous) throw new PayoutIdempotencyConflictError();
            throw new AppError("conflict", "Confirm the current payout fee using a new quote.");
          }
          const result = await requestPayout(trx, {
            ...scope,
            actor,
            wallet_id: input.walletId,
            account_id: input.accountId,
            currency: input.currency,
            amount_minor: BigInt(input.amountMinor),
            fee_minor: fee,
            release_earmarks: input.releaseEarmarks === true,
            idempotency_key: key,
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
