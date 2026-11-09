import {
  type PaginationQuery,
  type PayoutListResponse,
  type PayoutQuoteQuery,
  type PayoutQuoteResponse,
  type PayoutResponse,
  PayoutResponseSchema,
  payoutsContract,
  type RequestPayoutBody,
} from "@software/contract";
import {
  cancelPayoutRequest,
  type DatabaseClient,
  type DatabaseTransaction,
  findEligibleBankAccountForPayout,
  findPayoutById,
  findPayoutByIdempotencyKey,
  findWalletById,
  listMerchantPayouts,
  PayoutError,
  PayoutIdempotencyConflictError,
  type PayoutScope,
  requestPayout,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizePayoutRead, authorizePayoutWrite, requirePayoutActor } from "./access.js";
import { throwPayoutError } from "./errors.js";
import { toPayoutDto } from "./mappers.js";
import {
  assertPayoutFee,
  parsePayoutQuery,
  parsePayoutQuote,
  parsePayoutRequest,
  parsePayoutUuid,
} from "./validation.js";

export interface PayoutsServiceOptions {
  db: DatabaseClient;
  /** Read/lock the trusted fee policy in this transaction. No gateway I/O or money movement. */
  quoteFee(
    trx: DatabaseTransaction,
    input: PayoutScope & {
      wallet_id: string;
      bank_account_id: string;
      amount_minor: bigint;
      currency: "MAD";
    },
  ): Promise<bigint>;
}

export function createPayoutsService({ db, quoteFee }: PayoutsServiceOptions) {
  if (typeof quoteFee !== "function") throw new Error("A payout fee policy must be configured.");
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
    const bank = await findEligibleBankAccountForPayout(trx, {
      ...scope,
      payment_provider_id: wallet.payment_provider_id,
      bank_account_id: input.bankAccountId,
    });
    if (!bank) throw new PayoutError("bank_not_eligible");
    const amount = BigInt(input.amountMinor);
    const fee = await quoteFee(trx, {
      ...scope,
      wallet_id: wallet.id,
      bank_account_id: bank.id,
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
        return {
          quote: {
            amountMinor: input.amountMinor,
            feeMinor: fee.toString(),
            totalMinor: (BigInt(input.amountMinor) + fee).toString(),
            currency: input.currency,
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
        path: route.url.replace(":merchantId", scope.merchant_id).replace(":mode", scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: PayoutResponseSchema,
        authorize: (trx) => authorizePayoutWrite(trx, access, "request"),
        execute: async (trx) => {
          // A retained business request keeps its accepted fee after HTTP-cache expiry.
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
            bank_account_id: input.bankAccountId,
            currency: input.currency,
            amount_minor: BigInt(input.amountMinor),
            fee_minor: fee,
            idempotency_key: key,
          });
          return { payout: toPayoutDto(result.payout) };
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
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":mode", scope.mode)
          .replace(":payoutId", id),
        body: {},
        responseCode: 200,
        responseSchema: PayoutResponseSchema,
        authorize: (trx) => authorizePayoutWrite(trx, access, "cancel"),
        execute: async (trx) => {
          const result = await cancelPayoutRequest(trx, { ...scope, actor, payout_id: id });
          return { payout: toPayoutDto(result.payout) };
        },
      });
    } catch (error) {
      throwPayoutError(error);
    }
  }

  async function get(context: AuthContext | null, payoutId: string): Promise<PayoutResponse> {
    const scope = await authorizePayoutRead(db, context, "get");
    const payout = await findPayoutById(db, {
      ...scope,
      payout_id: parsePayoutUuid(payoutId, "Invalid payout identifier."),
    });
    if (!payout) throw new AppError("not_found", "Payout not found.");
    return { payout: toPayoutDto(payout) };
  }

  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<PayoutListResponse> {
    const scope = await authorizePayoutRead(db, context, "list");
    const input = parsePayoutQuery(query);
    if (
      input.cursor !== undefined &&
      !(await findPayoutById(db, { ...scope, payout_id: input.cursor }))
    ) {
      throw new AppError("validation_error", "Invalid payout cursor.");
    }
    const page = await listMerchantPayouts(db, {
      ...scope,
      limit: input.limit,
      ...(input.cursor === undefined ? {} : { after_payout_id: input.cursor }),
    });
    return { items: page.items.map(toPayoutDto), nextCursor: page.next_cursor };
  }
  return { quote, request, list, get, cancel };
}

export type PayoutsService = ReturnType<typeof createPayoutsService>;
