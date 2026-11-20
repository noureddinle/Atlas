import {
  type CheckoutOriginListResponse,
  type CheckoutOriginResponse,
  CheckoutOriginResponseSchema,
  type CreateCheckoutOriginBody,
  CreateCheckoutOriginBodySchema,
  checkoutContract,
  type ListCheckoutOriginsQuery,
  ListCheckoutOriginsQuerySchema,
  type UpdateCheckoutOriginBody,
  UpdateCheckoutOriginBodySchema,
} from "@atlas/contract";
import {
  CheckoutOriginError,
  type CheckoutOriginTarget,
  changeCheckoutOriginStatus,
  createCheckoutOrigin,
  type DatabaseClient,
  findCheckoutOriginById,
  listCheckoutOrigins,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../merchants/access/index.js";
import { toCheckoutOriginDto } from "./mappers.js";
import { parseCheckoutOriginId } from "./validation.js";

export interface CheckoutOriginsReadServiceOptions {
  db: DatabaseClient;
}

export function createCheckoutOriginsReadService({ db }: CheckoutOriginsReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "listOrigins" | "getOrigin",
  ) {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, checkoutContract[operation].config.access);

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListCheckoutOriginsQuery,
  ): Promise<CheckoutOriginListResponse> {
    const scope = await authorizeRead(context, "listOrigins");
    const parsed = ListCheckoutOriginsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin filters.");
    }

    const cursor = parsed.data.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findCheckoutOriginById(db, {
        ...scope,
        checkout_origin_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid checkout origin cursor.");
    }

    const page = await listCheckoutOrigins(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(parsed.data.active === undefined ? {} : { active: parsed.data.active === "true" }),
      ...(cursor === undefined ? {} : { after_checkout_origin_id: cursor }),
    });

    return {
      items: page.items.map(toCheckoutOriginDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    checkoutOriginId: string,
  ): Promise<CheckoutOriginResponse> {
    const scope = await authorizeRead(context, "getOrigin");

    const checkoutOrigin = await findCheckoutOriginById(db, {
      ...scope,
      checkout_origin_id: parseCheckoutOriginId(checkoutOriginId),
    });

    if (!checkoutOrigin) {
      throw new AppError("not_found", "Checkout origin not found.");
    }

    return { checkoutOrigin: toCheckoutOriginDto(checkoutOrigin) };
  }

  return { listOrigins: list, getOrigin: get };
}

export type CheckoutOriginsReadService = ReturnType<typeof createCheckoutOriginsReadService>;

export interface CheckoutOriginsWriteServiceOptions {
  db: DatabaseClient;
}

function throwCheckoutOriginError(error: unknown): never {
  if (error instanceof CheckoutOriginError) {
    switch (error.code) {
      case "merchant_not_found":
      case "origin_not_found":
        throw new AppError("not_found", "Checkout origin not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot activate checkout origins in this mode.");

      case "origin_conflict":
        throw new AppError("conflict", "Checkout origin already exists in this merchant and mode.");
    }
  }

  throw error;
}

export function createCheckoutOriginsWriteService({ db }: CheckoutOriginsWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateCheckoutOriginBody,
    key: string,
  ): Promise<CheckoutOriginResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateCheckoutOriginBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin.");
    }

    const url = new URL(parsed.data.origin);

    if (access.scope.mode === "live" && url.protocol !== "https:") {
      throw new AppError("validation_error", "Live checkout origins must use HTTPS.");
    }

    const input = { origin: url.origin };
    const route = checkoutContract.createOrigin;

    try {
      return await executeIdempotently<CheckoutOriginResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: CheckoutOriginResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const checkoutOrigin = await createCheckoutOrigin(trx, {
            ...access.scope,
            actor: access.actor,
            origin: input.origin,
          });

          return { checkoutOrigin: toCheckoutOriginDto(checkoutOrigin) };
        },
      });
    } catch (error) {
      throwCheckoutOriginError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    checkoutOriginId: string,
    body: UpdateCheckoutOriginBody,
    key: string,
  ): Promise<CheckoutOriginResponse> {
    const access = requireMerchantActor(context);
    const target: CheckoutOriginTarget = {
      ...access.scope,
      checkout_origin_id: parseCheckoutOriginId(checkoutOriginId),
    };

    const parsed = UpdateCheckoutOriginBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin update.");
    }

    const input = parsed.data;
    const route = checkoutContract.updateOrigin;

    try {
      return await executeIdempotently<CheckoutOriginResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":checkoutOriginId", target.checkout_origin_id),
        body: input,
        responseCode: 200,
        responseSchema: CheckoutOriginResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const checkoutOrigin = await changeCheckoutOriginStatus(trx, {
            ...target,
            actor: access.actor,
            active: input.active,
          });

          return { checkoutOrigin: toCheckoutOriginDto(checkoutOrigin) };
        },
      });
    } catch (error) {
      throwCheckoutOriginError(error);
    }
  }

  return { createOrigin: create, updateOrigin: update };
}

export type CheckoutOriginsWriteService = ReturnType<typeof createCheckoutOriginsWriteService>;
