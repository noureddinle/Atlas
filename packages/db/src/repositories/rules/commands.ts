import {
  MoneyRuleDefinitionSchema,
  type MoneyRuleDefinitionSnapshot,
  type MoneyRuleRun,
  MoneyRuleRunSchema,
} from "@atlas/contract";
import { sql } from "kysely";
import type { DatabaseTransaction } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import type {
  InsertMoneyRuleInput,
  MoneyRuleRunOutcome,
  MoneyRuleRunTarget,
  MoneyRuleTarget,
  QueueMoneyRuleRunInput,
  StoredMoneyRule,
  StoredMoneyRuleRun,
} from "./types.js";

export async function insertMoneyRule(
  trx: DatabaseTransaction,
  input: InsertMoneyRuleInput,
): Promise<StoredMoneyRule | undefined> {
  const definition = MoneyRuleDefinitionSchema.parse(input.definition);
  const enabled = input.enabled ?? false;

  return trx
    .insertInto("money_rules")
    .values({
      id: billingUuid(input.rule_id),
      merchant_id: billingUuid(input.merchant_id),
      definition,
      enabled,
      activated_at: enabled ? sql<Date>`statement_timestamp()` : null,
    })
    .onConflict((conflict) => conflict.column("id").doNothing())
    .returningAll()
    .executeTakeFirst();
}

export function disableMoneyRule(
  trx: DatabaseTransaction,
  input: MoneyRuleTarget,
): Promise<StoredMoneyRule | undefined> {
  const now = sql<Date>`statement_timestamp()`;

  return trx
    .updateTable("money_rules")
    .set({ enabled: false, updated_at: now })
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where("id", "=", billingUuid(input.rule_id))
    .where("enabled", "=", true)
    .returningAll()
    .executeTakeFirst();
}

export async function queueMoneyRuleRun(
  trx: DatabaseTransaction,
  input: QueueMoneyRuleRunInput,
): Promise<StoredMoneyRuleRun | undefined> {
  const merchantId = billingUuid(input.merchant_id);
  const ruleId = billingUuid(input.rule_id);
  const sourceEventId = billingUuid(input.source_event_id);

  const rule = await trx
    .selectFrom("money_rules")
    .select("definition")
    .where("merchant_id", "=", merchantId)
    .where("id", "=", ruleId)
    .where("enabled", "=", true)
    .where("activated_at", "<=", input.occurred_at)
    .forShare()
    .executeTakeFirst();

  if (!rule) return undefined;

  const definition = {
    ...MoneyRuleDefinitionSchema.parse(rule.definition),
    version: 1,
  } satisfies MoneyRuleDefinitionSnapshot;

  return trx
    .insertInto("money_rule_runs")
    .values({
      merchant_id: merchantId,
      rule_id: ruleId,
      source_event_id: sourceEventId,
      definition,
    })
    .onConflict((conflict) => conflict.columns(["rule_id", "source_event_id"]).doNothing())
    .returningAll()
    .executeTakeFirst();
}

/** Finish the run and its database effects in this same transaction. */
export function claimMoneyRuleRun(
  trx: DatabaseTransaction,
  input: MoneyRuleRunTarget,
): Promise<StoredMoneyRuleRun | undefined> {
  const now = sql<Date>`statement_timestamp()`;

  return trx
    .updateTable("money_rule_runs")
    .set({ status: "running", started_at: now, updated_at: now })
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where("rule_id", "=", billingUuid(input.rule_id))
    .where("id", "=", billingUuid(input.run_id))
    .where("status", "=", "queued")
    .returningAll()
    .executeTakeFirst();
}

export async function finishMoneyRuleRun(
  trx: DatabaseTransaction,
  target: MoneyRuleRunTarget,
  outcome: MoneyRuleRunOutcome,
): Promise<MoneyRuleRun> {
  const now = sql<Date>`statement_timestamp()`;

  const run = await trx
    .updateTable("money_rule_runs")
    .set({
      status: outcome.status,
      result: outcome.status === "succeeded" ? outcome.result : null,
      skip_reason: outcome.status === "skipped" ? outcome.skip_reason : null,
      failure_code: outcome.status === "failed" ? outcome.failure_code : null,
      completed_at: now,
      updated_at: now,
    })
    .where("merchant_id", "=", billingUuid(target.merchant_id))
    .where("rule_id", "=", billingUuid(target.rule_id))
    .where("id", "=", billingUuid(target.run_id))
    .where("status", "=", "running")
    .returningAll()
    .executeTakeFirstOrThrow();

  return MoneyRuleRunSchema.parse({
    id: run.id,
    merchantId: run.merchant_id,
    ruleId: run.rule_id,
    sourceEventId: run.source_event_id,
    definition: run.definition,
    status: run.status,
    result: run.result,
    skipReason: run.skip_reason,
    failureCode: run.failure_code,
    startedAt: run.started_at?.toISOString() ?? null,
    completedAt: run.completed_at?.toISOString() ?? null,
    createdAt: run.created_at.toISOString(),
    updatedAt: run.updated_at.toISOString(),
  });
}
