import type {
  InvoiceListResponse,
  ListSubscriptionInvoicesQuery,
  ListSubscriptionsQuery,
  SubscriptionListResponse,
  SubscriptionResponse,
} from "@atlas/contract";
import {
  ListSubscriptionInvoicesQuerySchema,
  ListSubscriptionsQuerySchema,
  subscriptionsContract,
} from "@atlas/contract";
import type { DatabaseClient, SubscriptionScope } from "@atlas/db";
import { findActiveUserSessionById, findSubscriptionById, listSubscriptions } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import type { InvoicesService } from "../invoices/index.js";
import { authorizeMerchantRead, requireMerchantActor } from "../merchants/access/index.js";
import { toSubscriptionDto } from "./mappers.js";
import { parseSubscriptionId } from "./validation.js";

export interface SubscriptionsReadServiceOptions {
  db: DatabaseClient;
}

export function createSubscriptionsReadService({ db }: SubscriptionsReadServiceOptions) {
  async function authorizeRead(
    context: AuthContext | null,
    operation: "list" | "get",
  ): Promise<SubscriptionScope> {
    const access = requireMerchantActor(context);

    await authorizeMerchantRead(db, access, subscriptionsContract[operation].config.access);

    return access.scope;
  }

  async function list(
    context: AuthContext | null,
    query: ListSubscriptionsQuery,
  ): Promise<SubscriptionListResponse> {
    const scope = await authorizeRead(context, "list");
    const parsed = ListSubscriptionsQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid subscription filters.");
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
      throw new AppError("validation_error", "Invalid subscription cursor.");
    }

    const page = await listSubscriptions(db, {
      ...scope,
      limit: Number(input.limit ?? "50"),
      ...(input.customerId === undefined ? {} : { customer_id: input.customerId.toLowerCase() }),
      ...(input.priceId === undefined ? {} : { price_id: input.priceId.toLowerCase() }),
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(cursor === undefined ? {} : { after_subscription_id: cursor }),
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

export type SubscriptionsReadService = ReturnType<typeof createSubscriptionsReadService>;

export interface SubscriptionInvoiceReadServiceOptions extends SubscriptionsReadServiceOptions {
  listInvoices: InvoicesService["list"];
}

export function createSubscriptionInvoiceReadService({
  db,
  listInvoices,
}: SubscriptionInvoiceReadServiceOptions) {
  async function invoices(
    context: AuthContext | null,
    subscriptionId: string,
    query: ListSubscriptionInvoicesQuery,
  ): Promise<InvoiceListResponse> {
    const access = requireMerchantActor(context);
    await authorizeMerchantRead(db, access, subscriptionsContract.invoices.config.access);

    const id = parseSubscriptionId(subscriptionId);
    const parsed = ListSubscriptionInvoicesQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid subscription invoice filters.");
    }

    if (!(await findSubscriptionById(db, { ...access.scope, subscription_id: id }))) {
      throw new AppError("not_found", "Subscription not found.");
    }

    return listInvoices(context, { ...parsed.data, subscriptionId: id });
  }

  return { invoices };
}

export function createSubscriptionStreamReadService({ db }: SubscriptionsReadServiceOptions) {
  const { get } = createSubscriptionsReadService({ db });

  async function getSnapshot(
    context: AuthContext | null,
    subscriptionId: string,
    signal: AbortSignal,
  ): Promise<SubscriptionResponse> {
    signal.throwIfAborted();

    const { principal } = requireMerchantActor(context);

    if (principal.kind === "session") {
      const session = await findActiveUserSessionById(db, principal.user.id, principal.session.id);

      signal.throwIfAborted();

      if (!session) {
        throw new AppError("unauthorized", "Authentication failed.");
      }
    }

    const snapshot = await get(context, subscriptionId);

    signal.throwIfAborted();

    return snapshot;
  }

  return { getSnapshot };
}

export type SubscriptionStreamReadService = ReturnType<typeof createSubscriptionStreamReadService>;
