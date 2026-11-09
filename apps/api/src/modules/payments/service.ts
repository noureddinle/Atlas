import {
  type CreatePaymentBody,
  CreatePaymentBodySchema,
  MerchantModeParamsSchema,
  type PaginationQuery,
  PaginationQuerySchema,
  type PaymentEventListResponse,
  type PaymentListResponse,
  type PaymentResponse,
  PaymentResponseSchema,
  paymentsContract,
  SequenceIdSchema,
  UuidSchema,
} from "@software/contract";
import {
  createPayment,
  type DatabaseClient,
  type DatabaseTransaction,
  findPaymentById,
  listMerchantPayments,
  listPaymentEvents,
  lockActiveApiKeyByHash,
  type Payment,
  PaymentError,
  PaymentIdempotencyConflictError,
  type PaymentScope,
  type PaymentTarget,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { lockMerchantAccess } from "../merchants/access.js";
import { toPaymentDto, toPaymentEventDto } from "./mappers.js";

const MAX_INT64 = 9223372036854775807n;

type PaymentOperation = keyof typeof paymentsContract;

export interface PaymentsServiceOptions {
  db: DatabaseClient;

  /** Persist the processing job using the supplied transaction. */
  enqueueProcessing(
    trx: DatabaseTransaction,
    target: PaymentTarget,
  ): Promise<void>;
}

function requireAccess(
  context: AuthContext | null,
  operation: PaymentOperation,
) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;
  const policy = paymentsContract[operation].config.access;

  if (!merchant || principal.kind === "checkout_token") {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: merchant.merchantId,
    mode: merchant.mode,
  });

  if (!parsed.success) {
    throw new AppError(
      "forbidden",
      "Merchant and mode access is required.",
    );
  }

  const scope: PaymentScope = {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };

  if (principal.kind === "session") {
    if (!policy.roles.some((role) => role === merchant.role)) {
      throw new AppError(
        "forbidden",
        "Your merchant role does not permit this operation.",
      );
    }
  } else if (
    principal.apiKey.merchant_id !== scope.merchant_id ||
    principal.apiKey.mode !== scope.mode ||
    !principal.apiKey.permissions.includes(policy.apiKeyPermission)
  ) {
    throw new AppError(
      "forbidden",
      "The API key does not permit this operation.",
    );
  }

  return { scope, principal };
}

function parseUuid(value: string, message: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError("validation_error", message);
  }

  return parsed.data.toLowerCase();
}

function parsePagination(query: PaginationQuery) {
  const parsed = PaginationQuerySchema.safeParse(query);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid pagination parameters.",
    );
  }

  return parsed.data;
}

function parseEventCursor(value: string): bigint {
  const parsed = SequenceIdSchema.safeParse(value);

  if (!parsed.success || BigInt(parsed.data) > MAX_INT64) {
    throw new AppError(
      "validation_error",
      "Invalid payment event cursor.",
    );
  }

  return BigInt(parsed.data);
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
        throw new AppError(
          "not_found",
          "Payment resource not found.",
        );

      case "verification_required":
        throw new AppError(
          "forbidden",
          "Merchant verification is required for this wallet.",
        );

      case "wallet_not_eligible":
        throw new AppError(
          "conflict",
          "The wallet cannot accept a new payment.",
        );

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
        throw new AppError(
          "conflict",
          "The payment link is not eligible for this payment.",
        );

      case "limits_invalid":
      case "account_configuration":
      case "receivable_not_ready":
        throw new AppError(
          "service_unavailable",
          "Payment processing is unavailable.",
        );
    }
  }

  throw error;
}

export function createPaymentsService({
  db,
  enqueueProcessing,
}: PaymentsServiceOptions) {
  async function loadPayment(
    target: PaymentTarget,
  ): Promise<Payment> {
    const payment = await findPaymentById(db, target);

    if (!payment) {
      throw new AppError("not_found", "Payment not found.");
    }

    return payment;
  }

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
      throw new AppError(
        "validation_error",
        "Invalid payment details or amount.",
      );
    }

    const input: CreatePaymentBody = {
      ...parsed.data,
      walletId: parsed.data.walletId.toLowerCase(),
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
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":mode", scope.mode),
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
            required_permission:
              route.config.access.apiKeyPermission,
          });

          if (
            !apiKey ||
            apiKey.id !== principal.apiKey.id ||
            apiKey.merchant_id !== scope.merchant_id
          ) {
            throw new AppError(
              "unauthorized",
              "Authentication failed.",
            );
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
            ...(input.paymentLinkId === undefined
              ? {}
              : { payment_link_id: input.paymentLinkId }),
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

  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<PaymentListResponse> {
    const { scope } = requireAccess(context, "list");
    const input = parsePagination(query);

    const cursor =
      input.cursor === undefined
        ? undefined
        : parseUuid(input.cursor, "Invalid payment cursor.");

    if (
      cursor !== undefined &&
      !(await findPaymentById(db, {
        ...scope,
        payment_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid payment cursor.",
      );
    }

    const page = await listMerchantPayments(db, {
      ...scope,
      limit: Number(input.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_payment_id: cursor }),
    });

    return {
      items: page.items.map(toPaymentDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    paymentId: string,
  ): Promise<PaymentResponse> {
    const { scope } = requireAccess(context, "get");

    const payment = await loadPayment({
      ...scope,
      payment_id: parseUuid(
        paymentId,
        "Invalid payment identifier.",
      ),
    });

    return { payment: toPaymentDto(payment) };
  }

  async function events(
    context: AuthContext | null,
    paymentId: string,
    query: PaginationQuery,
  ): Promise<PaymentEventListResponse> {
    const { scope } = requireAccess(context, "events");

    const target: PaymentTarget = {
      ...scope,
      payment_id: parseUuid(
        paymentId,
        "Invalid payment identifier.",
      ),
    };

    const input = parsePagination(query);

    const cursor =
      input.cursor === undefined
        ? undefined
        : parseEventCursor(input.cursor);

    await loadPayment(target);

    const page = await listPaymentEvents(db, {
      ...target,
      limit: Number(input.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_event_id: cursor }),
    });

    return {
      items: page.items.map(toPaymentEventDto),
      nextCursor: page.next_cursor?.toString() ?? null,
    };
  }

  return { create, list, get, events };
}

export type PaymentsService = ReturnType<
  typeof createPaymentsService
>;