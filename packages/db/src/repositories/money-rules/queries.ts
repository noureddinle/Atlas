import { MoneyRuleTriggerTypeSchema } from "@atlas/contract";
import { sql } from "kysely";
import type { DatabaseClient, DatabaseTransaction } from "../../client/types.js";
import { billingUuid } from "../shared/billing.js";
import type { ListEnabledMoneyRulesInput, MoneyRuleRunTarget, MoneyRuleTarget, StoredMoneyRule } from "./types.js";

export function findMoneyRuleById(
  db: DatabaseClient,
  input: MoneyRuleTarget,
): Promise<StoredMoneyRule | undefined> {
  return db
    .selectFrom("money_rules")
    .selectAll()
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where("id", "=", billingUuid(input.rule_id))
    .executeTakeFirst();
}

export function listEnabledMoneyRulesByTrigger(
  db: DatabaseClient,
  input: ListEnabledMoneyRulesInput,
): Promise<StoredMoneyRule[]> {
  const triggerType = MoneyRuleTriggerTypeSchema.parse(input.trigger_type);

  return db
    .selectFrom("money_rules")
    .selectAll()
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where(sql<boolean>`enabled`)
    .where(sql<string>`definition #>> '{trigger,type}'`, "=", triggerType)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
}

export function lockMoneyRuleForRun(trx: DatabaseTransaction, target: MoneyRuleRunTarget) {
  return trx
    .selectFrom("money_rule_runs as run")
    .innerJoin("money_rules as rule", (join) =>
      join.onRef("rule.id", "=", "run.rule_id").onRef("rule.merchant_id", "=", "run.merchant_id"),
    )
    .select([
      "rule.enabled",
      sql<boolean>`rule.definition = (run.definition - 'version')`.as("definition_matches"),
    ])
    .where("run.merchant_id", "=", billingUuid(target.merchant_id))
    .where("run.rule_id", "=", billingUuid(target.rule_id))
    .where("run.id", "=", billingUuid(target.run_id))
    .where("run.status", "=", "queued")
    .forNoKeyUpdate("rule")
    .executeTakeFirst();
}