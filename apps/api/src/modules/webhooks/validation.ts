import {
  type CreateWebhookEndpointBody,
  CreateWebhookEndpointBodySchema,
  type ListWebhookEndpointsQuery,
  ListWebhookEndpointsQuerySchema,
  type PaginationQuery,
  PaginationQuerySchema,
  SequenceIdSchema,
  type UpdateWebhookEndpointBody,
  UpdateWebhookEndpointBodySchema,
  UuidSchema,
  WebhookSubscriptionSchema,
} from "@software/contract";
import { AppError } from "@software/shared";

export function parseWebhookUuid(
  value: string,
  message = "Invalid webhook endpoint identifier.",
): string {
  const parsed = UuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data.toLowerCase();
}
export function parseWebhookDeliveryId(value: string): bigint {
  const parsed = SequenceIdSchema.safeParse(value);
  if (!parsed.success || BigInt(parsed.data) > 9223372036854775807n)
    throw new AppError("validation_error", "Invalid webhook delivery identifier.");
  return BigInt(parsed.data);
}
export function parseWebhookCreate(body: CreateWebhookEndpointBody): CreateWebhookEndpointBody {
  const parsed = CreateWebhookEndpointBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid webhook endpoint details.");
  return {
    url: new URL(parsed.data.url).href,
    eventTypes: WebhookSubscriptionSchema.parse([...parsed.data.eventTypes].sort()),
  };
}
export function parseWebhookUpdate(body: UpdateWebhookEndpointBody): UpdateWebhookEndpointBody {
  const parsed = UpdateWebhookEndpointBodySchema.safeParse(body);
  if (!parsed.success) throw new AppError("validation_error", "Invalid webhook endpoint changes.");
  return {
    ...parsed.data,
    ...(parsed.data.url === undefined ? {} : { url: new URL(parsed.data.url).href }),
    ...(parsed.data.eventTypes === undefined
      ? {}
      : { eventTypes: WebhookSubscriptionSchema.parse([...parsed.data.eventTypes].sort()) }),
  };
}
export function parseWebhookQuery(query: PaginationQuery) {
  const parsed = PaginationQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid webhook pagination.");
  return { limit: Number(parsed.data.limit ?? "50"), cursor: parsed.data.cursor };
}
export function parseWebhookEndpointQuery(query: ListWebhookEndpointsQuery) {
  const parsed = ListWebhookEndpointsQuerySchema.safeParse(query);
  if (!parsed.success) throw new AppError("validation_error", "Invalid webhook endpoint filters.");
  return {
    limit: Number(parsed.data.limit ?? "50"),
    cursor: parsed.data.cursor,
    includeInactive: parsed.data.includeInactive === "true",
  };
}
