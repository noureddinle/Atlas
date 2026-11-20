import {
  type CreatePaymentBody,
  CreatePaymentBodySchema,
  type PaymentResponse,
  PaymentResponseSchema,
  paymentsContract,
} from "@atlas/contract";
import {
  createPayment,
  type DatabaseClient,
  type DatabaseTransaction,
  lockActiveApiKeyByHash,
  PaymentError,
  PaymentIdempotencyConflictError,
  type PaymentTarget,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { lockMerchantAccess } from "../merchants/access/index.js";
import { requireAccess } from "./access.js";
import { toPaymentDto } from "./mappers.js";
import { MAX_INT64 } from "./validation.js";

export interface PaymentsWriteServiceOptions {
  db: DatabaseClient;

  /** Persist the processing job using the supplied transaction. */
  enqueueProcessing(trx: DatabaseTransaction, target: PaymentTarget): Promise<void>;
}

function throwPaymentError(error: unknown): never {
  if (error instanceof PaymentIdempotencyConflictError) {
    throw new AppError(
      "idempotency_conflict",
      "Idempotency-Key was used for another payment intent.",
    );
  }

  if (error instanceof PaymentError) {
    switch (error.code) {
      case "merchant_not_found":
      case "payment_not_found":
        throw new AppError("not_found", "Payment resource not found.");

      case "verification_required":
        throw new AppError("forbidden", "Merchant verification is required for this wallet.");

      case "wallet_not_eligible":
        throw new AppError("conflict", "The wallet cannot accept a new payment.");

      case "payment_provider_not_eligible":
        throw new AppError(
          "conflict",
          "The wallet's payment provider configuration is unavailable.",
        );

      case "single_transaction_limit":
        throw new AppError(
          "conflict",
          "The payment exceeds the wallet's single-transaction limit.",
        );

      case "payment_link_not_eligible":
        throw new AppError("conflict", "The payment link is not eligible for this payment.");

      case "limits_invalid":
      case "account_configuration":
      case "receivable_not_ready":
        throw new AppError("service_unavailable", "Payment processing is unavailable.");
      case "customer_not_eligible":
        throw new AppError("conflict", "Customer is unavailable in this merchant and mode.");
    }
  }

  throw error;
}

export function createPaymentsWriteService({ db, enqueueProcessing }: PaymentsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreatePaymentBody,
    key: string,
  ): Promise<PaymentResponse> {
    const { scope, principal } = requireAccess(context, "create");
    const parsed = CreatePaymentBodySchema.safeParse(body);

    if (
      !parsed.success ||
      parsed.data.amountMinor.length > 19 ||
      BigInt(parsed.data.amountMinor) > MAX_INT64
    ) {
      throw new AppError("validation_error", "Invalid payment details or amount.");
    }

    const input: CreatePaymentBody = {
      ...parsed.data,
      walletId: parsed.data.walletId.toLowerCase(),
      ...(parsed.data.customerId === undefined
        ? {}
        : { customerId: parsed.data.customerId.toLowerCase() }),
      ...(parsed.data.paymentLinkId === undefined
        ? {}
        : {
            paymentLinkId: parsed.data.paymentLinkId.toLowerCase(),
          }),
    };

    const route = paymentsContract.create;

    try {
      return await executeIdempotently<PaymentResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id).replace(":mode", scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: PaymentResponseSchema,

        authorize: async (trx) => {
          if (principal.kind === "session") {
            await lockMerchantAccess(
              trx,
              principal.user.id,
              scope.merchant_id,
              route.config.access.roles,
            );
            return;
          }

          const apiKey = await lockActiveApiKeyByHash(trx, {
            key_hash: principal.keyHash,
            mode: scope.mode,
            required_permission: route.config.access.apiKeyPermission,
          });

          if (
            !apiKey ||
            apiKey.id !== principal.apiKey.id ||
            apiKey.merchant_id !== scope.merchant_id
          ) {
            throw new AppError("unauthorized", "Authentication failed.");
          }
        },

        execute: async (trx) => {
          const result = await createPayment(trx, {
            ...scope,
            wallet_id: input.walletId,
            amount_minor: BigInt(input.amountMinor),
            currency: input.currency,
            idempotency_key: key,
            actor:
              principal.kind === "session"
                ? { kind: "user", id: principal.user.id }
                : { kind: "api_key", id: principal.apiKey.id },
            ...(input.paymentLinkId === undefined ? {} : { payment_link_id: input.paymentLinkId }),
            ...(input.customerId === undefined ? {} : { customer_id: input.customerId }),
          });

          if (!result.replayed) {
            await enqueueProcessing(trx, {
              ...scope,
              payment_id: result.payment.id,
            });
          }

          return {
            payment: toPaymentDto(result.payment),
          };
        },
      });
    } catch (error) {
      throwPaymentError(error);
    }
  }

  return { create };
}

export type PaymentsWriteService = ReturnType<typeof createPaymentsWriteService>;
