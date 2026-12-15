import type { ChatReadTool } from "@atlas/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { ApiKeyPermission } from "../api-keys/types.js";
import type { auditActions } from "./actions.js";

export type AuditLog = Selectable<Database["audit_logs"]>;

export type AuditAction = (typeof auditActions)[number];

export type AuditActor =
  | { kind: "user" | "api_key"; id: string }
  | { kind: "system"; name: "api" | "scheduler" | "migration" | "chat" }
  | {
      kind: "worker";
      name:
        | "process-payment-provider-callback"
        | "deliver-webhook"
        | "publish-outbox"
        | "reconcile-payment-provider"
        | "process-pot-opening"
        | "process-pot-closure"
        | "process-pot-transfer"
        | "process-account-application"
        | "process-main-account-opening"
        | "reconcile-account";
    };

export type AuditTarget =
  | { kind: "payment_provider"; id: number }
  | {
      kind:
        | "provider_account"
        | "recipient"
        | "account_verification"
        | "account_application"
        | "main_account_opening"
        | "account_reconciliation"
        | "api_key"
        | "merchant"
        | "customer"
        | "product"
        | "plan"
        | "price"
        | "tax_rate"
        | "invoice"
        | "subscription"
        | "user"
        | "session"
        | "token"
        | "verification"
        | "wallet"
        | "earmark"
        | "pot"
        | "pot_transfer"
        | "payment"
        | "refund"
        | "payout"
        | "ledger_transaction"
        | "ledger_account"
        | "settlement"
        | "reconciliation_run"
        | "payment_link"
        | "checkout_session"
        | "webhook_endpoint"
        | "monitoring_alert"
        | "checkout_origin"
        | "storage_file"
        | "money_rule"
        | "oauth_grant";
      id: string;
    };

export interface AuditMetadata {
  request_id?: string;
  related_user_id?: string;
  previous_key_id?: string;
  verification_id?: string;
  reversal_of?: string;
  permissions?: readonly ApiKeyPermission[];
  from_role?: Selectable<Database["merchant_members"]>["role"];
  to_role?: Selectable<Database["merchant_members"]>["role"];
  from_merchant_status?: Selectable<Database["merchants"]>["status"];
  to_merchant_status?: Selectable<Database["merchants"]>["status"];
  expires_at?: Date;
  affected_count?: bigint;
  callback_id?: bigint;
  delivery_id?: bigint;
  from_alert_status?: Selectable<Database["monitoring_alerts"]>["status"];
  to_alert_status?: Selectable<Database["monitoring_alerts"]>["status"];
  chat_action?: {
    chat_run_id: string;
    action_index: number;
  };
  chat_tool?: ChatReadTool;
}

export interface AppendAuditLogInput {
  merchant_id?: string | null;
  actor: AuditActor;
  action: AuditAction;
  target?: AuditTarget | null;
  ip?: string | null;
  metadata?: AuditMetadata;
}

export interface ListMerchantAuditLogsInput {
  merchant_id: string;
  limit?: number;
  after_audit_id?: bigint;
}

export interface AuditLogPage {
  items: AuditLog[];
  next_cursor: bigint | null;
}
