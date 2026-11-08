import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import type { AuditActor } from "../audit-logs/types.js";
import type { monitoringAlertColumns } from "./columns.js";

type AlertRow = Selectable<Database["monitoring_alerts"]>;

export type MonitoringAlert = Pick<AlertRow, (typeof monitoringAlertColumns)[number]>;
export type MonitoringAlertStatus = AlertRow["status"];

/** What the alert is about. Every reference must belong to the alert's merchant. */
export interface MonitoringAlertSubject {
  wallet_id?: string | null;
  payment_id?: string | null;
  payout_id?: string | null;
  ledger_transaction_id?: string | null;
}

export interface RaiseMonitoringAlertInput extends MonitoringAlertSubject {
  merchant_id: string;
  /** Rule identifier, e.g. "RAPID_IN_OUT", "TIER_LIMIT_NEAR". */
  rule_code: string;
  /** 1 (informational) to 5 (urgent). */
  severity: number;
  /** Rule evidence: counts, amounts as strings, time windows. No PII or secrets. */
  details: JsonObject;
  actor: AuditActor;
  request_id?: string;
}

export interface RaiseMonitoringAlertResult {
  alert: MonitoringAlert;
  /** False when an open/reviewing alert for the same rule and subject already existed. */
  created: boolean;
}

export interface ChangeMonitoringAlertStatusInput {
  alert_id: string;
  expected_status: MonitoringAlertStatus;
  status: MonitoringAlertStatus;
  /** A staff user or the system. Merchants (API keys) may not review alerts. */
  actor: AuditActor;
  request_id?: string;
}

export interface ListMonitoringAlertQueueInput {
  statuses?: readonly MonitoringAlertStatus[];
  min_severity?: number;
  limit?: number;
  after_alert_id?: string;
}

export interface ListMerchantMonitoringAlertsInput {
  merchant_id: string;
  limit?: number;
  after_alert_id?: string;
}

export interface MonitoringAlertPage {
  items: MonitoringAlert[];
  next_cursor: string | null;
}
