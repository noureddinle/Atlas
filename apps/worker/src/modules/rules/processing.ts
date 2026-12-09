import {
  type MoneyRuleDefinitionSnapshot,
  MoneyRuleDefinitionSnapshotSchema,
  type MoneyRuleRun,
} from "@atlas/contract";
import {
  claimMoneyRuleRun,
  type DatabaseClient,
  type DatabaseTransaction,
  finishMoneyRuleRun,
  lockMerchantById,
  lockMoneyRuleForRun,
  type MoneyRuleRunOutcome,
  type MoneyRuleRunTarget,
  withTransaction,
} from "@atlas/db";

export interface MoneyRuleActionInput extends MoneyRuleRunTarget {
  source_event_id: string;
  started_at: Date;
  activated_at: Date;
  definition: MoneyRuleDefinitionSnapshot;
}

interface MoneyRuleProcessorOptions {
  db: DatabaseClient;
  executeAction(
    trx: DatabaseTransaction,
    input: MoneyRuleActionInput,
  ): Promise<MoneyRuleRunOutcome>;
}

export function createMoneyRuleProcessor({ db, executeAction }: MoneyRuleProcessorOptions) {
  async function process(
    target: MoneyRuleRunTarget,
    signal?: AbortSignal,
  ): Promise<MoneyRuleRun | undefined> {
    signal?.throwIfAborted();

    return withTransaction(db, async (trx) => {
      if (!(await lockMerchantById(trx, target.merchant_id))) return undefined;

      const rule = await lockMoneyRuleForRun(trx, target);
      if (!rule) return undefined;

      const run = await claimMoneyRuleRun(trx, target);
      if (!run) return undefined;

      signal?.throwIfAborted();

      let outcome: MoneyRuleRunOutcome;
      if (!rule.enabled || rule.activated_at === null) {
        outcome = { status: "skipped", skip_reason: "rule_disabled" };
      } else if (!rule.definition_matches) {
        outcome = { status: "skipped", skip_reason: "rule_changed" };
      } else {
        if (run.started_at === null) throw new Error("Claimed money rule run has no start time.");

        outcome = await executeAction(trx, {
          merchant_id: run.merchant_id,
          rule_id: run.rule_id,
          run_id: run.id,
          source_event_id: run.source_event_id,
          started_at: run.started_at,
          activated_at: rule.activated_at,
          definition: MoneyRuleDefinitionSnapshotSchema.parse(run.definition),
        });
      }

      signal?.throwIfAborted();
      const finished = await finishMoneyRuleRun(trx, target, outcome);
      signal?.throwIfAborted();
      return finished;
    });
  }

  return { process };
}
