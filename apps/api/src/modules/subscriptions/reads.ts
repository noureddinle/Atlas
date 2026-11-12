import type {
  ListSubscriptionsQuery,
  SubscriptionListResponse,
  SubscriptionResponse,
} from "@software/contract";
import {
  ListSubscriptionsQuerySchema,
  subscriptionsContract,
} from "@software/contract";
import type {
  DatabaseClient,
  SubscriptionScope,
} from "@software/db";
import {
  findSubscriptionById,
  listSubscriptions,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import {
  authorizeMerchantRead,
  requireMerchantActor,
} from "../../middleware/index.js";
import { toSubscriptionDto } from "./mappers.js";
import { parseSubscriptionId } from "./validation.js";

export interface SubscriptionsReadServiceOptions {
  db: DatabaseClient;
}

export function createSubscriptionsReadService({
  db,
}: SubscriptionsReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "list" | "get",
  ): Promise<SubscriptionScope> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(
      db,
      access,
      subscriptionsContract[operation].config.access,
    );

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListSubscriptionsQuery,
  ): Promise<SubscriptionListResponse> {
    const scope = await authorizeRead(context, "list");
    const parsed = ListSubscriptionsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid subscription filters.",
      );
    }

    const input = parsed.data;
    const cursor = input.cursor?.toLowerCase();

    if (
      cursor !== undefined &&
      !(await findSubscriptionById(db, {
        ...scope,
        subscription_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid subscription cursor.",
      );
    }

    const page = await listSubscriptions(db, {
      ...scope,
      limit: Number(input.limit ?? "50"),
      ...(input.customerId === undefined
        ? {}
        : { customer_id: input.customerId.toLowerCase() }),
      ...(input.priceId === undefined
        ? {}
        : { price_id: input.priceId.toLowerCase() }),
      ...(input.status === undefined
        ? {}
        : { status: input.status }),
      ...(cursor === undefined
        ? {}
        : { after_subscription_id: cursor }),
    });

    return {
      items: page.items.map(toSubscriptionDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    subscriptionId: string,
  ): Promise<SubscriptionResponse> {
    const scope = await authorizeRead(context, "get");

    const subscription = await findSubscriptionById(db, {
      ...scope,
      subscription_id: parseSubscriptionId(subscriptionId),
    });

    if (!subscription) {
      throw new AppError("not_found", "Subscription not found.");
    }

    return {
      subscription: toSubscriptionDto(subscription),
    };
  }

  return { list, get };
}

export type SubscriptionsReadService = ReturnType<
  typeof createSubscriptionsReadService
>;