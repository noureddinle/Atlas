import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { type AuditAction, appendAuditLog, serializeAuditActor } from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import { merchantMayOperate } from "../shared/validation.js";
import { planColumns } from "./columns.js";
import { PlanError } from "./errors.js";
import type {
  ChangePlanStatusInput,
  CreatePlanInput,
  Plan,
  PlanScope,
  PlanTarget,
  UpdatePlanInput,
} from "./types.js";
import {
  normalizePlanName,
  normalizePlanScope,
  normalizePlanUuid,
  normalizePlanWriteFields,
} from "./validation.js";

function auditContext(input: Pick<CreatePlanInput, "actor" | "request_id">) {
  serializeAuditActor(input.actor);

  return {
    actor: input.actor,
    metadata: {
      ...(input.request_id === undefined
        ? {}
        : {
            request_id: normalizePlanUuid(input.request_id),
          }),
    },
  };
}

async function auditPlan(
  trx: Transaction<Database>,
  plan: Plan,
  action: Extract<AuditAction, `plan.${string}`>,
  context: ReturnType<typeof auditContext>,
): Promise<void> {
  await appendAuditLog(trx, {
    merchant_id: plan.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "plan", id: plan.id },
    metadata: { ...context.metadata, mode: plan.mode },
  });
}

async function lockMerchant(
  trx: Transaction<Database>,
  scope: PlanScope,
  requireEligible: boolean,
): Promise<void> {
  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) {
    throw new PlanError("merchant_not_found");
  }

  if (requireEligible && !merchantMayOperate(merchant, scope.mode)) {
    throw new PlanError("merchant_not_eligible");
  }
}

async function lockParentProduct(
  trx: Transaction<Database>,
  scope: PlanScope,
  requireActive: boolean,
): Promise<void> {
  const product = await trx
    .selectFrom("products")
    .select(["id", "active"])
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", scope.product_id)
    .forUpdate()
    .executeTakeFirst();

  if (!product) {
    throw new PlanError("product_not_found");
  }

  if (requireActive && !product.active) {
    throw new PlanError("product_inactive");
  }
}

async function lockPlan(trx: Transaction<Database>, input: PlanTarget): Promise<Plan> {
  const plan = await trx
    .selectFrom("plans")
    .select(planColumns)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("product_id", "=", input.product_id)
    .where("id", "=", input.plan_id)
    .forUpdate()
    .executeTakeFirst();

  if (!plan) {
    throw new PlanError("plan_not_found");
  }

  return plan;
}

// The caller owns the transaction. Lock merchant, then product, then plan.
export async function createPlan(
  trx: Transaction<Database>,
  input: CreatePlanInput,
): Promise<Plan> {
  const scope = normalizePlanScope(input);
  const fields = normalizePlanWriteFields(input);
  const name = normalizePlanName(input.name);
  const context = auditContext(input);

  await lockMerchant(trx, scope, true);
  await lockParentProduct(trx, scope, true);

  const plan = await trx
    .insertInto("plans")
    .values({
      ...scope,
      name,
      description: fields.description ?? null,
      active: true,
      metadata: fields.metadata ?? {},
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(planColumns)
    .executeTakeFirstOrThrow();

  await auditPlan(trx, plan, "plan.created", context);

  return plan;
}

export async function updatePlan(
  trx: Transaction<Database>,
  input: UpdatePlanInput,
): Promise<Plan> {
  const scope = normalizePlanScope(input);
  const planId = normalizePlanUuid(input.plan_id);
  const fields = normalizePlanWriteFields(input);
  const context = auditContext(input);

  if (Object.keys(fields).length === 0) {
    throw new RangeError("Plan update requires at least one field");
  }

  await lockMerchant(trx, scope, true);
  await lockParentProduct(trx, scope, false);
  await lockPlan(trx, { ...scope, plan_id: planId });

  const plan = await trx
    .updateTable("plans")
    .set({
      ...fields,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("product_id", "=", scope.product_id)
    .where("id", "=", planId)
    .returning(planColumns)
    .executeTakeFirstOrThrow();

  await auditPlan(trx, plan, "plan.updated", context);

  return plan;
}

export async function changePlanStatus(
  trx: Transaction<Database>,
  input: ChangePlanStatusInput,
): Promise<Plan> {
  if (typeof input.active !== "boolean") {
    throw new RangeError("Plan active status must be a boolean");
  }

  const scope = normalizePlanScope(input);
  const planId = normalizePlanUuid(input.plan_id);
  const context = auditContext(input);

  // Archiving remains available for inactive products or ineligible merchants.
  await lockMerchant(trx, scope, input.active);
  await lockParentProduct(trx, scope, input.active);

  const current = await lockPlan(trx, {
    ...scope,
    plan_id: planId,
  });

  if (current.active === input.active) {
    return current;
  }

  const plan = await trx
    .updateTable("plans")
    .set({
      active: input.active,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("product_id", "=", scope.product_id)
    .where("id", "=", planId)
    .returning(planColumns)
    .executeTakeFirstOrThrow();

  await auditPlan(trx, plan, input.active ? "plan.reactivated" : "plan.deactivated", context);

  return plan;
}
