import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonObject } from "../../generated/db.js";
import type { AuditActor } from "../audit-logs/index.js";
import type { planColumns } from "./columns.js";

type PlanRow = Selectable<Database["plans"]>;

export type Plan = Pick<PlanRow, (typeof planColumns)[number]>;

export interface PlanScope {
  merchant_id: string;
  product_id: string;
  mode: PlanRow["mode"];
}

export interface PlanTarget extends PlanScope {
  plan_id: string;
}

export interface ListPlansInput extends PlanScope {
  active?: boolean;
  limit?: number;
  after_plan_id?: string;
}

export interface PlanPage {
  items: Plan[];
  next_cursor: string | null;
}

interface Audited {
  actor: AuditActor;
  request_id?: string;
}

export interface PlanWriteFields {
  name?: string;
  description?: string | null;

  /** Technical metadata only. Supplied objects replace the stored object. */
  metadata?: JsonObject;
}

export interface CreatePlanInput extends PlanScope, PlanWriteFields, Audited {
  name: string;
}

export interface UpdatePlanInput extends PlanTarget, PlanWriteFields, Audited {}

export interface ChangePlanStatusInput extends PlanTarget, Audited {
  active: boolean;
}
