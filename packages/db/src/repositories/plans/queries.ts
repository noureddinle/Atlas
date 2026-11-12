import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { planColumns } from "./columns.js";
import type { ListPlansInput, Plan, PlanPage, PlanScope, PlanTarget } from "./types.js";
import { normalizePlanListInput, normalizePlanScope, normalizePlanUuid } from "./validation.js";

function scopedPlans(db: Kysely<Database>, scope: PlanScope) {
  return db
    .selectFrom("plans")
    .where("plans.merchant_id", "=", scope.merchant_id)
    .where("plans.mode", "=", scope.mode)
    .where("plans.product_id", "=", scope.product_id);
}

export async function findPlanById(
  db: Kysely<Database>,
  input: PlanTarget,
): Promise<Plan | undefined> {
  return scopedPlans(db, normalizePlanScope(input))
    .select(planColumns)
    .where("plans.id", "=", normalizePlanUuid(input.plan_id))
    .executeTakeFirst();
}

export async function listPlans(db: Kysely<Database>, input: ListPlansInput): Promise<PlanPage> {
  const scope = normalizePlanListInput(input);

  let query = scopedPlans(db, scope)
    .select(planColumns)
    .orderBy("plans.created_at", "desc")
    .orderBy("plans.id", "desc")
    .limit(scope.limit + 1);

  if (scope.active !== undefined) {
    query = query.where("plans.active", "=", scope.active);
  }

  if (scope.after_plan_id !== undefined) {
    const cursor = scopedPlans(db, scope)
      .select(["plans.created_at", "plans.id"])
      .where("plans.id", "=", scope.after_plan_id);

    query = query.where(
      sql<boolean>`
        (plans.created_at, plans.id) < (${cursor})
      `,
    );
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor: rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}
