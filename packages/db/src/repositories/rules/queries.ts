import { MoneyRuleTriggerTypeSchema } from "@atlas/contract";
import { sql } from "kysely";
import type { DatabaseClient, DatabaseTransaction } from "../../client/types.js";
import { assertBillingPeriod, billingUuid } from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import type {
  ListEnabledMoneyRulesInput,
  ListMoneyRulesInput,
  MoneyRuleAmountPeriodInput,
  MoneyRulePage,
  MoneyRuleRunTarget,
  MoneyRuleTarget,
  StoredMoneyRule,
} from "./types.js";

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

export async function listMoneyRules(
  db: DatabaseClient,
  input: ListMoneyRulesInput,
): Promise<MoneyRulePage> {
  const limit = pageLimit(input.limit, "Money rules");
  const scoped = db
    .selectFrom("money_rules")
    .where("merchant_id", "=", billingUuid(input.merchant_id));

  let query = scoped
    .selectAll()
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);

  if (input.after_rule_id !== undefined) {
    const cursor = scoped
      .select(["created_at", "id"])
      .where("id", "=", billingUuid(input.after_rule_id));

    query = query.where(sql<boolean>`(created_at, id) < (${cursor})`);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);

  return {
    items,
    next_cursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null,
  };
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
    .where("activated_at", "<=", input.occurred_at)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
}

export async function wasMoneyRuleActiveAt(
  trx: DatabaseTransaction,
  input: MoneyRuleTarget & { occurred_at: Date },
): Promise<boolean> {
  const rule = await trx
    .selectFrom("money_rules")
    .select("id")
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where("id", "=", billingUuid(input.rule_id))
    .where("enabled", "=", true)
    .where("activated_at", "<=", input.occurred_at)
    .executeTakeFirst();

  return rule !== undefined;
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

export async function sumSuccessfulRuleAmountMinor(
  db: DatabaseClient,
  input: MoneyRuleAmountPeriodInput,
): Promise<bigint> {
  assertBillingPeriod(input.period_start, input.period_end);

  const row = await db
    .selectFrom("money_rule_runs")
    .select(
      sql<string>`coalesce(sum((result ->> 'amountMinor')::bigint), 0)::text`.as("amount_minor"),
    )
    .where("merchant_id", "=", billingUuid(input.merchant_id))
    .where("rule_id", "=", billingUuid(input.rule_id))
    .where("status", "=", "succeeded")
    .where("started_at", ">=", input.period_start)
    .where("started_at", "<", input.period_end)
    .executeTakeFirstOrThrow();

  return BigInt(row.amount_minor);
}
