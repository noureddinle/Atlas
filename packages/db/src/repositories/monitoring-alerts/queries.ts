import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";
import { pageLimit } from "../shared/validation.js";
import { monitoringAlertColumns } from "./columns.js";
import type {
  ListMerchantMonitoringAlertsInput,
  ListMonitoringAlertQueueInput,
  MonitoringAlert,
  MonitoringAlertPage,
} from "./types.js";
import { assertAlertStatus, assertSeverity } from "./validation.js";

// Compliance/operations tools only.
export async function findMonitoringAlertById(
  db: Kysely<Database>,
  alertId: string,
): Promise<MonitoringAlert | undefined> {
  return db
    .selectFrom("monitoring_alerts")
    .select(monitoringAlertColumns)
    .where("id", "=", normalizeLedgerUuid(alertId))
    .executeTakeFirst();
}

// Review queue: oldest first, open and reviewing by default.
export async function listMonitoringAlertQueue(
  db: Kysely<Database>,
  input: ListMonitoringAlertQueueInput = {},
): Promise<MonitoringAlertPage> {
  const limit = pageLimit(input.limit, "Alert");
  const statuses = input.statuses ?? ["open", "reviewing"];
  if (!Array.isArray(statuses) || statuses.length === 0) {
    throw new RangeError("Alert queue needs at least one status");
  }
  for (const status of statuses) assertAlertStatus(status);
  let query = db
    .selectFrom("monitoring_alerts")
    .select(monitoringAlertColumns)
    .where("status", "in", [...statuses])
    .orderBy("created_at", "asc")
    .orderBy("id", "asc")
    .limit(limit + 1);
  if (input.min_severity !== undefined) {
    assertSeverity(input.min_severity);
    query = query.where("severity", ">=", input.min_severity);
  }
  if (input.after_alert_id !== undefined) {
    query = query.where(sql<boolean>`
      (monitoring_alerts.created_at, monitoring_alerts.id) > (
        SELECT cursor.created_at, cursor.id FROM public.monitoring_alerts AS cursor
        WHERE cursor.id = ${normalizeLedgerUuid(input.after_alert_id)}::uuid
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}

// One merchant's alert history, newest first (compliance view).
export async function listMerchantMonitoringAlerts(
  db: Kysely<Database>,
  input: ListMerchantMonitoringAlertsInput,
): Promise<MonitoringAlertPage> {
  const merchantId = normalizeLedgerUuid(input.merchant_id);
  const limit = pageLimit(input.limit, "Alert");
  let query = db
    .selectFrom("monitoring_alerts")
    .select(monitoringAlertColumns)
    .where("merchant_id", "=", merchantId)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_alert_id !== undefined) {
    query = query.where(sql<boolean>`
      (monitoring_alerts.created_at, monitoring_alerts.id) < (
        SELECT cursor.created_at, cursor.id FROM public.monitoring_alerts AS cursor
        WHERE cursor.id = ${normalizeLedgerUuid(input.after_alert_id)}::uuid
          AND cursor.merchant_id = ${merchantId}::uuid
      )
    `);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
