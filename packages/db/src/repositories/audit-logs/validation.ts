import { isIP } from "node:net";
import { ChatReadToolSchema } from "@atlas/contract";
import type { JsonObject } from "../../generated/db.js";
import { assertApiKeyPermissions } from "../api-keys/validation.js";
import { auditActions } from "./actions.js";
import type { AuditAction, AuditActor, AuditMetadata, AuditTarget } from "./types.js";

export function assertUuid(value: string): void {
  if (typeof value !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) {
    throw new RangeError("Audit identifiers must be UUIDs");
  }
}

export function assertAuditAction(value: AuditAction): void {
  if (!auditActions.some((action) => action === value)) {
    throw new RangeError("Unknown audit action");
  }
}

export function serializeAuditActor(actor: AuditActor): string {
  if (actor.kind === "user" || actor.kind === "api_key") {
    assertUuid(actor.id);
    return `${actor.kind}:${actor.id}`;
  }
  if (actor.kind === "system" && ["api", "scheduler", "migration", "chat"].includes(actor.name)) {
    return `system:${actor.name}`;
  }
  if (
    actor.kind === "worker" &&
    [
      "process-payment-provider-callback",
      "deliver-webhook",
      "publish-outbox",
      "reconcile-payment-provider",
      "process-pot-opening",
      "process-pot-closure",
      "process-pot-transfer",
      "process-account-application",
      "process-main-account-opening",
      "reconcile-account",
    ].includes(actor.name)
  ) {
    const storedName =
      actor.name === "process-payment-provider-callback"
        ? "process-acquirer-callback"
        : actor.name === "reconcile-payment-provider"
          ? "reconcile-partner"
          : actor.name;
    return `worker:${storedName}`;
  }
  throw new RangeError("Unknown audit actor");
}

export function serializeAuditTarget(target: AuditTarget): string {
  if (target.kind === "payment_provider") {
    if (!Number.isInteger(target.id) || target.id < 1 || target.id > 32767) {
      throw new RangeError("Audit paymentProvider target must be a positive SMALLINT");
    }
    return `payment_provider:${target.id}`;
  }
  if (
    ![
      "provider_account",
      "recipient",
      "account_verification",
      "account_application",
      "main_account_opening",
      "account_reconciliation",
      "api_key",
      "merchant",
      "customer",
      "product",
      "plan",
      "price",
      "tax_rate",
      "invoice",
      "subscription",
      "user",
      "session",
      "token",
      "verification",
      "wallet",
      "earmark",
      "pot",
      "pot_transfer",
      "payment",
      "refund",
      "payout",
      "ledger_transaction",
      "ledger_account",
      "settlement",
      "reconciliation_run",
      "payment_link",
      "checkout_session",
      "webhook_endpoint",
      "monitoring_alert",
      "checkout_origin",
      "storage_file",
      "money_rule",
      "oauth_grant",
    ].includes(target.kind)
  ) {
    throw new RangeError("Unknown audit target");
  }
  assertUuid(target.id);
  return `${target.kind}:${target.id}`;
}

export function assertAuditIp(value: string): void {
  if (typeof value !== "string" || isIP(value) === 0) {
    throw new RangeError("Audit IP must be a valid IP address");
  }
}

export function serializeAuditMetadata(metadata: AuditMetadata = {}): JsonObject {
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
    throw new RangeError("Audit metadata must be a structured object");
  }
  const data: JsonObject = {};

  for (const field of [
    "request_id",
    "related_user_id",
    "previous_key_id",
    "verification_id",
    "reversal_of",
  ] as const) {
    const value = metadata[field];
    if (value !== undefined) {
      assertUuid(value);
      data[field] = value;
    }
  }

  if (metadata.permissions !== undefined) {
    if (!Array.isArray(metadata.permissions)) throw new RangeError("Invalid audit permissions");
    if (metadata.permissions.length > 0) assertApiKeyPermissions(metadata.permissions);
    data.permissions = [...metadata.permissions];
  }

  for (const field of ["from_role", "to_role"] as const) {
    const value = metadata[field];
    if (value !== undefined) {
      if (!["owner", "admin", "developer", "viewer"].includes(value)) {
        throw new RangeError("Unknown audit membership role");
      }
      data[field] = value;
    }
  }
  for (const field of ["from_merchant_status", "to_merchant_status"] as const) {
    const value = metadata[field];
    if (value !== undefined) {
      if (
        !["draft", "submitted", "under_review", "approved", "rejected", "suspended"].includes(value)
      ) {
        throw new RangeError("Unknown audit merchant status");
      }
      data[field] = value;
    }
  }
  if (metadata.expires_at !== undefined) {
    if (!(metadata.expires_at instanceof Date) || !Number.isFinite(metadata.expires_at.getTime())) {
      throw new RangeError("Audit expiry must be a valid Date");
    }
    data.expires_at = metadata.expires_at.toISOString();
  }
  if (metadata.affected_count !== undefined) {
    if (typeof metadata.affected_count !== "bigint" || metadata.affected_count < 0n) {
      throw new RangeError("Audit affected count must be a non-negative bigint");
    }
    data.affected_count = metadata.affected_count.toString();
  }
  for (const field of ["callback_id", "delivery_id"] as const) {
    const value = metadata[field];
    if (value !== undefined) {
      if (typeof value !== "bigint" || value < 1n) {
        throw new RangeError("Audit callback/delivery IDs must be positive bigints");
      }
      data[field] = value.toString();
    }
  }
  for (const field of ["from_alert_status", "to_alert_status"] as const) {
    const value = metadata[field];
    if (value !== undefined) {
      if (!["open", "reviewing", "escalated", "dismissed"].includes(value)) {
        throw new RangeError("Unknown audit alert status");
      }
      data[field] = value;
    }
  }

  if (metadata.chat_tool !== undefined) {
    const parsed = ChatReadToolSchema.safeParse(metadata.chat_tool);
    if (!parsed.success) throw new RangeError("Unknown audit chat tool");
    data.chat_tool = parsed.data;
  }

  const chatAction = metadata.chat_action;

  if (chatAction !== undefined) {
    if (typeof chatAction !== "object" || chatAction === null || Array.isArray(chatAction)) {
      throw new RangeError("Audit chat action must be an object");
    }

    assertUuid(chatAction.chat_run_id);

    if (!Number.isSafeInteger(chatAction.action_index) || chatAction.action_index < 0) {
      throw new RangeError("Audit chat action index must be a non-negative integer");
    }

    data.chat_action = {
      chat_run_id: chatAction.chat_run_id,
      action_index: chatAction.action_index,
    };
  }
  return data;
}
