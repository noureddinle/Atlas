import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonValue } from "../../generated/db.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { OutboxEventType } from "../outbox/event-types.js";
import type { webhookDeliveryColumns, webhookEndpointColumns } from "./columns.js";

type EndpointRow = Selectable<Database["webhook_endpoints"]>;
type DeliveryRow = Selectable<Database["webhook_deliveries"]>;

export type WebhookEndpoint = Pick<EndpointRow, (typeof webhookEndpointColumns)[number]>;
/** Trusted configuration/rotation code only. Never expose this projection in a DTO. */
export type WebhookEndpointCredentials = WebhookEndpoint & Pick<EndpointRow, "secret_encrypted">;

export type WebhookDelivery = Pick<DeliveryRow, (typeof webhookDeliveryColumns)[number]>;
export type WebhookDeliveryStatus = DeliveryRow["status"];

/** "*" (all events) on its own, or an explicit list from the event catalogue. */
export type WebhookEventSubscription = readonly ["*"] | readonly OutboxEventType[];

export interface WebhookScope {
  merchant_id: string;
  mode: EndpointRow["mode"];
}

export interface WebhookEndpointTarget extends WebhookScope {
  endpoint_id: string;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface CreateWebhookEndpointInput extends WebhookScope, Audited {
  /** Optional server-generated UUID for binding the encrypted secret before insertion. */
  endpoint_id?: string;
  url: string;
  event_types: WebhookEventSubscription;
  /** Signing secret, encrypted by the service (packages/crypto FieldEncryptor). */
  secret_encrypted: Buffer;
}

export interface UpdateWebhookEndpointInput extends WebhookEndpointTarget, Audited {
  url?: string;
  event_types?: WebhookEventSubscription;
}

export interface RotateWebhookSecretInput extends WebhookEndpointTarget, Audited {
  secret_encrypted: Buffer;
  /** The secret the caller read; a concurrent rotation makes this stale. */
  expected_secret_encrypted: Buffer;
}

export interface ChangeWebhookEndpointStatusInput extends WebhookEndpointTarget, Audited {}

export interface DisableWebhookEndpointResult {
  endpoint: WebhookEndpoint;
  /** Pending deliveries abandoned (status "failed", last_error "endpoint_disabled"). */
  abandoned_deliveries: bigint;
}

export interface ClaimWebhookDeliveriesInput {
  limit?: number;
  /** How long the claimed attempt is reserved before another worker may retry it. */
  lease_seconds?: number;
}

/** Everything the delivery worker needs. Trusted worker code only. */
export interface ClaimedWebhookDelivery {
  delivery_id: bigint;
  attempt: number;
  /** Pass back when recording the outcome; only this claim may record it. */
  claim_token: string;
  endpoint_id: string;
  url: string;
  secret_encrypted: Buffer;
  event: {
    id: string;
    merchant_id: string;
    mode: EndpointRow["mode"];
    type: string;
    data: JsonValue;
    created_at: Date;
  };
}

export interface DeliveryAttemptTarget {
  delivery_id: bigint;
  /** From the claim. A lost lease or a manual resend invalidates it. */
  claim_token: string;
  /** From the claim; selects the retry delay. */
  attempt: number;
}

export interface RecordDeliverySucceededInput extends DeliveryAttemptTarget {
  response_code: number;
  response_ms: number;
}

export interface RecordDeliveryFailedInput extends DeliveryAttemptTarget {
  response_code: number | null;
  response_ms: number | null;
  /** Technical code: "http_500", "timeout", "connection_refused", "tls_error"… */
  error_code: string;
  /** From a Retry-After header, if any. Never shortens the backoff schedule. */
  retry_after_seconds?: number;
}

export interface RetryWebhookDeliveryInput extends WebhookScope, Audited {
  delivery_id: bigint;
}

export interface ListWebhookEndpointsInput extends WebhookScope {
  include_inactive?: boolean;
  limit?: number;
  after_endpoint_id?: string;
}

export interface WebhookEndpointPage {
  items: WebhookEndpoint[];
  next_cursor: string | null;
}

export interface ListWebhookDeliveriesInput extends WebhookScope {
  endpoint_id?: string;
  event_id?: string;
  status?: WebhookDeliveryStatus;
  limit?: number;
  after_delivery_id?: bigint;
}

export interface WebhookDeliveryPage {
  items: WebhookDelivery[];
  next_cursor: bigint | null;
}

export interface WebhookDeliveryBacklog {
  due: bigint;
  oldest_due_at: Date | null;
}
