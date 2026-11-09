import type { DatabaseClient } from "@software/db";
import type { IdempotencyResponseEncryption } from "../../idempotency/index.js";
import { createWebhookDeliveriesService } from "./deliveries.js";
import type { WebhookHostLookup } from "./destination.js";
import { createWebhookEndpointsService } from "./endpoints.js";

export interface WebhooksServiceOptions {
  db: DatabaseClient;
  encryptor: IdempotencyResponseEncryption;
  /** Resolver injection for isolated tests. Production uses node:dns/promises lookup. */
  lookupHost?: WebhookHostLookup;
}

export function createWebhooksService(options: WebhooksServiceOptions) {
  if (
    !options.encryptor ||
    typeof options.encryptor.encrypt !== "function" ||
    typeof options.encryptor.decrypt !== "function"
  ) {
    throw new Error("A webhook field encryptor must be configured");
  }
  return { ...createWebhookEndpointsService(options), ...createWebhookDeliveriesService(options) };
}
export type WebhooksService = ReturnType<typeof createWebhooksService>;
