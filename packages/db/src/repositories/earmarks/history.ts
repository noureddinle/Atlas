import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import {
  type AuditActor,
  serializeAuditActor,
} from "../audit-logs/index.js";
import { earmarkEventColumns } from "./columns.js";
import type {
  Earmark,
  EarmarkEvent,
  EarmarkEventType,
} from "./types.js";

export function appendEarmarkEvent(
  trx: Transaction<Database>,
  earmark: Earmark,
  eventType: EarmarkEventType,
  actor: AuditActor,
): Promise<EarmarkEvent> {
  const serializedActor = serializeAuditActor(actor);

  return trx
    .insertInto("earmark_events")
    .values({
      merchant_id: earmark.merchant_id,
      earmark_id: earmark.id,
      event_type: eventType,
      actor: serializedActor,
      name: earmark.name,
      amount_minor: earmark.amount_minor,
      target_amount_minor: earmark.target_amount_minor,
      archived_at: earmark.archived_at,
    })
    .returning(earmarkEventColumns)
    .executeTakeFirstOrThrow();
}