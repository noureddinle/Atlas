import {
  ListMerchantCheckoutOriginsQuerySchema,
  merchantCheckoutOriginsContract,
} from "@software/contract";
import type {
  ListMerchantCheckoutOriginsQuery,
  MerchantCheckoutOriginListResponse,
  MerchantCheckoutOriginResponse,
} from "@software/contract";
import {
  findMerchantCheckoutOriginById,
  listMerchantCheckoutOrigins,
} from "@software/db";
import type { DatabaseClient } from "@software/db";
import { AppError } from "@software/shared";
import {
  authorizeMerchantRead,
  requireMerchantActor,
} from "../../middleware/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { toMerchantCheckoutOriginDto } from "./mappers.js";
import { parseCheckoutOriginId } from "./validation.js";

export interface MerchantCheckoutOriginsReadServiceOptions {
  db: DatabaseClient;
}

export function createMerchantCheckoutOriginsReadService({
  db,
}: MerchantCheckoutOriginsReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "list" | "get",
  ) {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(
      db,
      access,
      merchantCheckoutOriginsContract[operation].config.access,
    );

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListMerchantCheckoutOriginsQuery,
  ): Promise<MerchantCheckoutOriginListResponse> {
    const scope = await authorizeRead(context, "list");
    const parsed = ListMerchantCheckoutOriginsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid checkout origin filters.");
    }

    const cursor = parsed.data.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findMerchantCheckoutOriginById(db, {
        ...scope,
        checkout_origin_id: cursor,
      }))
    ) {
      throw new AppError("validation_error", "Invalid checkout origin cursor.");
    }

    const page = await listMerchantCheckoutOrigins(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(parsed.data.active === undefined
        ? {}
        : { active: parsed.data.active === "true" }),
      ...(cursor === undefined ? {} : { after_checkout_origin_id: cursor }),
    });

    return {
      items: page.items.map(toMerchantCheckoutOriginDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    checkoutOriginId: string,
  ): Promise<MerchantCheckoutOriginResponse> {
    const scope = await authorizeRead(context, "get");

    const checkoutOrigin = await findMerchantCheckoutOriginById(db, {
      ...scope,
      checkout_origin_id: parseCheckoutOriginId(checkoutOriginId),
    });

    if (!checkoutOrigin) {
      throw new AppError("not_found", "Checkout origin not found.");
    }

    return { checkoutOrigin: toMerchantCheckoutOriginDto(checkoutOrigin) };
  }

  return { list, get };
}

export type MerchantCheckoutOriginsReadService = ReturnType<
  typeof createMerchantCheckoutOriginsReadService
>;