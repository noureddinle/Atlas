import {
  type AcknowledgedResponse,
  AcknowledgedResponseSchema,
  type PaginationQuery,
  type WebhookDeliveryListResponse,
  type WebhookDeliveryResponse,
  webhooksContract,
} from "@software/contract";
import { findWebhookDeliveryById, listWebhookDeliveries, retryWebhookDelivery } from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeWebhookWrite, requireWebhookAccess } from "./access.js";
import { throwWebhookError } from "./errors.js";
import { toWebhookDeliveryDto } from "./mappers.js";
import { loadWebhookDelivery, loadWebhookEndpoint } from "./resources.js";
import type { WebhooksServiceOptions } from "./service.js";
import { parseWebhookDeliveryId, parseWebhookQuery, parseWebhookUuid } from "./validation.js";

export function createWebhookDeliveriesService({ db }: Pick<WebhooksServiceOptions, "db">) {
  async function deliveries(
    context: AuthContext | null,
    endpointId: string,
    query: PaginationQuery,
  ): Promise<WebhookDeliveryListResponse> {
    const { scope } = await requireWebhookAccess(db, context, "deliveries");
    const target = { ...scope, endpoint_id: parseWebhookUuid(endpointId) };
    const input = parseWebhookQuery(query);
    const cursor = input.cursor === undefined ? undefined : parseWebhookDeliveryId(input.cursor);
    await loadWebhookEndpoint(db, target);
    if (cursor !== undefined) {
      const delivery = await findWebhookDeliveryById(db, { ...scope, delivery_id: cursor });
      if (!delivery || delivery.endpoint_id !== target.endpoint_id)
        throw new AppError("validation_error", "Invalid webhook delivery cursor.");
    }
    const page = await listWebhookDeliveries(db, {
      ...target,
      limit: input.limit,
      ...(cursor === undefined ? {} : { after_delivery_id: cursor }),
    });
    return {
      items: page.items.map(toWebhookDeliveryDto),
      nextCursor: page.next_cursor?.toString() ?? null,
    };
  }
  async function delivery(
    context: AuthContext | null,
    endpointId: string,
    deliveryId: string,
  ): Promise<WebhookDeliveryResponse> {
    const { scope } = await requireWebhookAccess(db, context, "delivery");
    const target = { ...scope, endpoint_id: parseWebhookUuid(endpointId) };
    const id = parseWebhookDeliveryId(deliveryId);
    await loadWebhookEndpoint(db, target);
    return { delivery: toWebhookDeliveryDto(await loadWebhookDelivery(db, target, id)) };
  }
  async function retry(
    context: AuthContext | null,
    endpointId: string,
    deliveryId: string,
    key: string,
  ): Promise<AcknowledgedResponse> {
    const access = await requireWebhookAccess(db, context, "retry");
    const { scope, actor } = access;
    const target = { ...scope, endpoint_id: parseWebhookUuid(endpointId) };
    const id = parseWebhookDeliveryId(deliveryId);
    const route = webhooksContract.retry;
    try {
      return await executeIdempotently<AcknowledgedResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":mode", scope.mode)
          .replace(":endpointId", target.endpoint_id)
          .replace(":deliveryId", id.toString()),
        body: {},
        responseCode: 202,
        responseSchema: AcknowledgedResponseSchema,
        authorize: (trx) => authorizeWebhookWrite(trx, access, "retry"),
        execute: async (trx) => {
          await loadWebhookEndpoint(trx, target);
          await loadWebhookDelivery(trx, target, id);
          await retryWebhookDelivery(trx, { ...scope, actor, delivery_id: id });
          return { accepted: true };
        },
      });
    } catch (error) {
      throwWebhookError(error);
    }
  }
  return { deliveries, delivery, retry };
}
