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
} from "@atlas/contract";
import {
  expireCheckoutSession,
  findCheckoutSessionById,
  listMerchantCheckoutSessions,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeRead, authorizeWrite, requireActor } from "./access.js";
import { createCheckoutCreationService } from "./creation.js";
import { throwCheckoutError } from "./errors.js";
import { toCheckoutSessionDto } from "./mappers.js";
import type { CheckoutServiceOptions } from "./service.js";
import { createCheckoutToken, createCheckoutUrlBuilder } from "./tokens.js";
import { assertRedirectOrigins, parseCreateBody, parseUuid } from "./validation.js";

export function createCheckoutMerchantService({
  db,
  crypto,
  enqueuePublication,
  responseEncryption,
  publicCheckoutBaseUrl,
  getAllowedRedirectOrigins,
}: Pick<
  CheckoutServiceOptions,
  | "db"
  | "crypto"
  | "enqueuePublication"
  | "responseEncryption"
  | "publicCheckoutBaseUrl"
  | "getAllowedRedirectOrigins"
>) {
  const checkoutUrl = createCheckoutUrlBuilder(publicCheckoutBaseUrl);
  const creation = createCheckoutCreationService({ crypto, enqueuePublication });
  async function create(
    context: AuthContext | null,
    body: CreateCheckoutSessionBody,
    key: string,
  ): Promise<CreateCheckoutSessionResponse> {
    const access = requireActor(context);
    const { scope } = access;
    const input = parseCreateBody(body);
    const route = checkoutContract.create;

    try {
      return await executeIdempotently<CreateCheckoutSessionResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id),
        body: input,
        responseCode: 201,
        responseSchema: CreateCheckoutSessionResponseSchema,
        responseEncryption,

        authorize: async (trx) => {
          await authorizeWrite(trx, access, "create");

          const origins = await getAllowedRedirectOrigins(trx, {
            merchantId: scope.merchant_id,
          });

          assertRedirectOrigins(origins, [input.successUrl, input.cancelUrl]);
        },

        execute: async (trx) => {
          const secret = createCheckoutToken();
          const session = await creation.create(trx, access, input, secret.hash);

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
