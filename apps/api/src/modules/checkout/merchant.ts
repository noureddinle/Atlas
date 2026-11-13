import {
  type CheckoutSessionListResponse,
  type CheckoutSessionResponse,
  CheckoutSessionResponseSchema,
  type CreateCheckoutSessionBody,
  type CreateCheckoutSessionResponse,
  CreateCheckoutSessionResponseSchema,
  checkoutContract,
  type PaginationQuery,
  PaginationQuerySchema,
} from "@software/contract";
import {
  createCheckoutSession,
  expireCheckoutSession,
  findCheckoutSessionById,
  listMerchantCheckoutSessions,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { toTaxConfigurationInput } from "../tax-rates/index.js";
import { authorizeRead, authorizeWrite, requireActor } from "./access.js";
import { throwCheckoutError } from "./errors.js";
import { toCheckoutSessionDto } from "./mappers.js";
import type { CheckoutServiceOptions } from "./service.js";
import { createCheckoutToken, createCheckoutUrlBuilder } from "./tokens.js";
import { assertRedirectOrigins, parseCreateBody, parseUuid } from "./validation.js";

export function createCheckoutMerchantService({
  db,
  responseEncryption,
  publicCheckoutBaseUrl,
  getAllowedRedirectOrigins,
}: Pick<
  CheckoutServiceOptions,
  "db" | "responseEncryption" | "publicCheckoutBaseUrl" | "getAllowedRedirectOrigins"
>) {
  const checkoutUrl = createCheckoutUrlBuilder(publicCheckoutBaseUrl);
  async function create(
    context: AuthContext | null,
    body: CreateCheckoutSessionBody,
    key: string,
  ): Promise<CreateCheckoutSessionResponse> {
    const access = requireActor(context);
    const { scope, actor } = access;
    const input = parseCreateBody(body);
    const route = checkoutContract.create;

    try {
      return await executeIdempotently<CreateCheckoutSessionResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id).replace(":mode", scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: CreateCheckoutSessionResponseSchema,
        responseEncryption,

        authorize: async (trx) => {
          await authorizeWrite(trx, access, "create");

          const origins = await getAllowedRedirectOrigins(trx, {
            merchantId: scope.merchant_id,
            mode: scope.mode,
          });

          assertRedirectOrigins(origins, [input.successUrl, input.cancelUrl]);
        },

        execute: async (trx) => {
          const secret = createCheckoutToken();
          const common = {
            ...scope,
            actor,
            wallet_id: input.walletId,
            public_token_hash: secret.hash,
            success_url: input.successUrl,
            cancel_url: input.cancelUrl,
            ...(input.locale === undefined ? {} : { locale: input.locale }),
            ...(input.expiresInSeconds === undefined
              ? {}
              : { expires_in_seconds: input.expiresInSeconds }),
          };

          const session =
            "invoiceId" in input
              ? await createCheckoutSession(trx, { ...common, invoice_id: input.invoiceId })
              : await createCheckoutSession(trx, {
                  ...common,
                  amount_minor: BigInt(input.amountMinor),
                  currency: input.currency,
                  ...toTaxConfigurationInput(input),

                  ...(input.customerId === undefined ? {} : { customer_id: input.customerId }),

                  ...(input.lineItems === undefined
                    ? {}
                    : {
                        line_items: input.lineItems.map((item) => ({
                          name: item.name,
                          quantity: item.quantity,
                          unit_amount_minor: BigInt(item.unitAmountMinor),
                          ...(item.imageUrl === undefined ? {} : { image_url: item.imageUrl }),
                          ...(item.taxRateId === undefined ? {} : { tax_rate_id: item.taxRateId }),
                        })),
                      }),
                });

          return {
            checkoutSession: toCheckoutSessionDto(session),
            url: checkoutUrl(secret.token),
          };
        },
      });
    } catch (error) {
      throwCheckoutError(error);
    }
  }

  async function get(
    context: AuthContext | null,
    checkoutSessionId: string,
  ): Promise<CheckoutSessionResponse> {
    const scope = await authorizeRead(db, context, "get");

    const session = await findCheckoutSessionById(db, {
      ...scope,
      checkout_session_id: parseUuid(checkoutSessionId, "Invalid checkout session identifier."),
    });

    if (!session) {
      throw new AppError("not_found", "Checkout session not found.");
    }

    return {
      checkoutSession: toCheckoutSessionDto(session),
    };
  }

  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<CheckoutSessionListResponse> {
    const scope = await authorizeRead(db, context, "list");
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    const input = parsed.data;

    const cursor =
      input.cursor === undefined ? undefined : parseUuid(input.cursor, "Invalid checkout cursor.");

    if (
      cursor !== undefined &&
      !(await findCheckoutSessionById(db, {
        ...scope,
        checkout_session_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid checkout cursor.");
    }

    const page = await listMerchantCheckoutSessions(db, {
      ...scope,
      limit: Number(input.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_checkout_session_id: cursor }),
    });

    return {
      items: page.items.map(toCheckoutSessionDto),
      nextCursor: page.next_cursor,
    };
  }

  async function expire(
    context: AuthContext | null,
    checkoutSessionId: string,
    key: string,
  ): Promise<CheckoutSessionResponse> {
    const access = requireActor(context);
    const { scope, actor } = access;

    const sessionId = parseUuid(checkoutSessionId, "Invalid checkout session identifier.");

    const route = checkoutContract.expire;

    try {
      return await executeIdempotently<CheckoutSessionResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":mode", scope.mode)
          .replace(":checkoutSessionId", sessionId),
        body: {},
        responseCode: 200,
        responseSchema: CheckoutSessionResponseSchema,

        authorize: (trx) => authorizeWrite(trx, access, "expire"),

        execute: async (trx) => {
          const result = await expireCheckoutSession(trx, {
            ...scope,
            checkout_session_id: sessionId,
            actor,
          });

          return {
            checkoutSession: toCheckoutSessionDto(result.session),
          };
        },
      });
    } catch (error) {
      throwCheckoutError(error);
    }
  }

  return { create, get, list, expire };
}
