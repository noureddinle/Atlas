import type {
  MoneyRuleDefinition,
  MoneyRuleRunFailureCode,
  MoneyRuleRunResult,
  MoneyRuleRunSkipReason,
  MoneyRuleTriggerType,
} from "@atlas/contract";
import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";

export type StoredMoneyRule = Selectable<Database["money_rules"]>;

export interface MoneyRuleScope {
  merchant_id: string;
}

export interface MoneyRuleTarget extends MoneyRuleScope {
  rule_id: string;
}

export interface ListEnabledMoneyRulesInput extends MoneyRuleScope {
  trigger_type: MoneyRuleTriggerType;
  occurred_at: Date;
}

export interface InsertMoneyRuleInput extends MoneyRuleTarget {
  definition: MoneyRuleDefinition;
}

export type StoredMoneyRuleRun = Selectable<Database["money_rule_runs"]>;

export interface QueueMoneyRuleRunInput extends MoneyRuleTarget {
  source_event_id: string;
  occurred_at: Date;
}

export interface MoneyRuleRunTarget extends MoneyRuleTarget {
  run_id: string;
}

export type MoneyRuleRunOutcome =
  | { status: "succeeded"; result: MoneyRuleRunResult }
  | { status: "skipped"; skip_reason: MoneyRuleRunSkipReason }
  | { status: "failed"; failure_code: MoneyRuleRunFailureCode };

export interface MoneyRuleAmountPeriodInput extends MoneyRuleTarget {
  period_start: Date;
  period_end: Date;
}

export interface InsertMoneyRuleInput extends MoneyRuleTarget {
  definition: MoneyRuleDefinition;
  enabled?: boolean;
}

export interface ListMoneyRulesInput extends MoneyRuleScope {
  limit?: number;
  after_rule_id?: string;
}

export interface MoneyRulePage {
  items: StoredMoneyRule[];
  next_cursor: string | null;
}
