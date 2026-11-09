import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import type { AuditActor } from "../audit-logs/types.js";
import {
  normalizeLedgerActor,
  normalizeLedgerScope,
  normalizeLedgerUuid,
} from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { merchantMayOperate } from "../shared/validation.js";
import { webhookEndpointColumns } from "./columns.js";
import { WebhookError } from "./errors.js";
import type {
  ChangeWebhookEndpointStatusInput,
  CreateWebhookEndpointInput,
  DisableWebhookEndpointResult,
  RotateWebhookSecretInput,
  UpdateWebhookEndpointInput,
  WebhookEndpoint,
  WebhookEndpointTarget,
  WebhookScope,
} from "./types.js";
import {
  assertWebhookEventTypes,
  assertWebhookSecret,
  assertWebhookUrl,
  MAX_ACTIVE_WEBHOOK_ENDPOINTS,
} from "./validation.js";

function prepare(input: WebhookScope & { actor: AuditActor; request_id?: string }) {
  const requestId =
    input.request_id === undefined ? undefined : normalizeLedgerUuid(input.request_id);
  return {
    scope: normalizeLedgerScope(input),
    actor: normalizeLedgerActor(input.actor),
    metadata: { mode: input.mode, ...(requestId === undefined ? {} : { request_id: requestId }) },
  };
}

function target(input: WebhookEndpointTarget) {
  return { ...normalizeLedgerScope(input), endpoint_id: normalizeLedgerUuid(input.endpoint_id) };
}

async function lockEligibleMerchant(trx: Transaction<Database>, scope: WebhookScope) {
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new WebhookError("merchant_not_found");
  if (!merchantMayOperate(merchant, scope.mode)) throw new WebhookError("merchant_not_eligible");
  return merchant;
}

async function assertBelowEndpointLimit(trx: Transaction<Database>, scope: WebhookScope) {
  const { count } = await trx
    .selectFrom("webhook_endpoints")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("active", "=", true)
    .executeTakeFirstOrThrow();
  if (Number(count) >= MAX_ACTIVE_WEBHOOK_ENDPOINTS) throw new WebhookError("endpoint_limit");
}

async function existingEndpoint(trx: Transaction<Database>, input: WebhookEndpointTarget) {
  const endpoint = await trx
    .selectFrom("webhook_endpoints")
    .select(webhookEndpointColumns)
    .where("id", "=", input.endpoint_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .executeTakeFirst();
  if (!endpoint) throw new WebhookError("endpoint_not_found");
  return endpoint;
}

// The service generates the signing secret (packages/crypto
// generateWebhookSecret), shows it once, and passes only its encryption here.
// Checking the URL resolves to a public address (SSRF) is the service's job.
export async function createWebhookEndpoint(
  trx: Transaction<Database>,
  input: CreateWebhookEndpointInput,
): Promise<WebhookEndpoint> {
  const { scope, actor, metadata } = prepare(input);
  assertWebhookUrl(input.url);
  assertWebhookEventTypes(input.event_types);
  assertWebhookSecret(input.secret_encrypted);
  await lockEligibleMerchant(trx, scope);
  await assertBelowEndpointLimit(trx, scope);
  const endpoint = await trx
    .insertInto("webhook_endpoints")
    .values({
      ...(input.endpoint_id === undefined ? {} : { id: normalizeLedgerUuid(input.endpoint_id) }),
      merchant_id: scope.merchant_id,
      mode: scope.mode,
      url: input.url,
      event_types: [...input.event_types],
      secret_encrypted: input.secret_encrypted,
      active: true,
      created_at: sql<Date>`statement_timestamp()`,
    })
    .returning(webhookEndpointColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: scope.merchant_id,
    actor,
    action: "webhook_endpoint.created",
    target: { kind: "webhook_endpoint", id: endpoint.id },
    metadata,
  });
  return endpoint;
}

export async function updateWebhookEndpoint(
  trx: Transaction<Database>,
  input: UpdateWebhookEndpointInput,
): Promise<WebhookEndpoint> {
  const { actor, metadata } = prepare(input);
  const where = target(input);
  if (input.url === undefined && input.event_types === undefined) {
    throw new RangeError("Provide a new URL and/or event types");
  }
  if (input.url !== undefined) assertWebhookUrl(input.url);
  if (input.event_types !== undefined) assertWebhookEventTypes(input.event_types);
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new WebhookError("merchant_not_found");
  const endpoint = await trx
    .updateTable("webhook_endpoints")
    .set({
      ...(input.url === undefined ? {} : { url: input.url }),
      ...(input.event_types === undefined ? {} : { event_types: [...input.event_types] }),
    })
    .where("id", "=", where.endpoint_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .returning(webhookEndpointColumns)
    .executeTakeFirst();
  if (!endpoint) throw new WebhookError("endpoint_not_found");
  await appendAuditLog(trx, {
    merchant_id: where.merchant_id,
    actor,
    action: "webhook_endpoint.updated",
    target: { kind: "webhook_endpoint", id: endpoint.id },
    metadata,
  });
  return endpoint;
}

// Optimistic: a stale snapshot of the secret cannot overwrite a newer rotation.
// Rotation takes effect for every attempt claimed after commit.
export async function rotateWebhookEndpointSecret(
  trx: Transaction<Database>,
  input: RotateWebhookSecretInput,
): Promise<WebhookEndpoint> {
  const { actor, metadata } = prepare(input);
  const where = target(input);
  assertWebhookSecret(input.secret_encrypted);
  assertWebhookSecret(input.expected_secret_encrypted, "Expected webhook secret");
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new WebhookError("merchant_not_found");
  const endpoint = await trx
    .updateTable("webhook_endpoints")
    .set({ secret_encrypted: input.secret_encrypted })
    .where("id", "=", where.endpoint_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .where("secret_encrypted", "=", input.expected_secret_encrypted)
    .returning(webhookEndpointColumns)
    .executeTakeFirst();
  if (!endpoint) {
    await existingEndpoint(trx, where);
    throw new WebhookError("stale_secret");
  }
  await appendAuditLog(trx, {
    merchant_id: where.merchant_id,
    actor,
    action: "webhook_endpoint.secret_rotated",
    target: { kind: "webhook_endpoint", id: endpoint.id },
    metadata,
  });
  return endpoint;
}

// Disabling abandons the endpoint's pending deliveries so nothing is sent to a
// URL the merchant turned off. Already-disabled endpoints are returned as-is.
export async function disableWebhookEndpoint(
  trx: Transaction<Database>,
  input: ChangeWebhookEndpointStatusInput,
): Promise<DisableWebhookEndpointResult> {
  const { actor, metadata } = prepare(input);
  const where = target(input);
  if (!(await lockMerchantById(trx, where.merchant_id)))
    throw new WebhookError("merchant_not_found");
  const endpoint = await trx
    .updateTable("webhook_endpoints")
    .set({ active: false })
    .where("id", "=", where.endpoint_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .where("active", "=", true)
    .returning(webhookEndpointColumns)
    .executeTakeFirst();
  if (!endpoint) return { endpoint: await existingEndpoint(trx, where), abandoned_deliveries: 0n };

  const abandoned = await trx
    .updateTable("webhook_deliveries")
    .set({
      status: "failed",
      next_retry_at: null,
      claim_token: null,
      last_error: "endpoint_disabled",
    })
    .where("endpoint_id", "=", endpoint.id)
    .where("status", "=", "pending")
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: where.merchant_id,
    actor,
    action: "webhook_endpoint.disabled",
    target: { kind: "webhook_endpoint", id: endpoint.id },
    metadata: { ...metadata, affected_count: abandoned.numUpdatedRows },
  });
  return { endpoint, abandoned_deliveries: abandoned.numUpdatedRows };
}

// Re-enabling does not resend abandoned deliveries; the merchant retries the
// ones they need with `retryWebhookDelivery`.
export async function enableWebhookEndpoint(
  trx: Transaction<Database>,
  input: ChangeWebhookEndpointStatusInput,
): Promise<WebhookEndpoint> {
  const { actor, metadata } = prepare(input);
  const where = target(input);
  await lockEligibleMerchant(trx, where);
  const current = await existingEndpoint(trx, where);
  if (current.active) return current;
  await assertBelowEndpointLimit(trx, where);
  const endpoint = await trx
    .updateTable("webhook_endpoints")
    .set({ active: true })
    .where("id", "=", where.endpoint_id)
    .where("merchant_id", "=", where.merchant_id)
    .where("mode", "=", where.mode)
    .where("active", "=", false)
    .returning(webhookEndpointColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: where.merchant_id,
    actor,
    action: "webhook_endpoint.enabled",
    target: { kind: "webhook_endpoint", id: endpoint.id },
    metadata,
  });
  return endpoint;
}
