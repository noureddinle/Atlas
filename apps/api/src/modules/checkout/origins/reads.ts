import type {
  CheckoutOriginListResponse,
  CheckoutOriginResponse,
  ListCheckoutOriginsQuery,
} from "@software/contract";
import { checkoutOriginsContract, ListCheckoutOriginsQuerySchema } from "@software/contract";
import type { DatabaseClient } from "@software/db";
import { findCheckoutOriginById, listCheckoutOrigins } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../../middleware/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../../../middleware/index.js";
import { toCheckoutOriginDto } from "./mappers.js";
import { parseCheckoutOriginId } from "./validation.js";

export interface CheckoutOriginsReadServiceOptions {
  db: DatabaseClient;
}

export function createCheckoutOriginsReadService({ db }: CheckoutOriginsReadServiceOptions) {
  async function authorizeRead(context: AuthContext | null, operation: "list" | "get") {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, checkoutOriginsContract[operation].config.access);

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListCheckoutOriginsQuery,
  ): Promise<CheckoutOriginListResponse> {
    const scope = await authorizeRead(context, "list");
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
    const scope = await authorizeRead(context, "get");

    const checkoutOrigin = await findCheckoutOriginById(db, {
      ...scope,
      checkout_origin_id: parseCheckoutOriginId(checkoutOriginId),
    });

    if (!checkoutOrigin) {
      throw new AppError("not_found", "Checkout origin not found.");
    }

    return { checkoutOrigin: toCheckoutOriginDto(checkoutOrigin) };
  }

  return { list, get };
}

export type CheckoutOriginsReadService = ReturnType<typeof createCheckoutOriginsReadService>;
