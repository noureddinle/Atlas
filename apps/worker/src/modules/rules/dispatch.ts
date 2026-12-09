import { type DispatchMoneyRuleRunsPayload, MoneyRuleDefinitionSchema } from "@atlas/contract";
import {
  type DatabaseClient,
  findOutboxEventById,
  listEnabledMoneyRulesByTrigger,
  queueMoneyRuleRun,
  withTransaction,
} from "@atlas/db";
import { type JobHandler, type JobQueue, processMoneyRuleRunJob } from "@atlas/infra";
import { readCapturedPayment } from "./capture.js";

interface MoneyRuleDispatchOptions {
  db: DatabaseClient;
  queue: Pick<JobQueue, "send">;
}

export function createMoneyRuleDispatchHandler({
  db,
  queue,
}: MoneyRuleDispatchOptions): JobHandler<DispatchMoneyRuleRunsPayload> {
  return async ({ merchantId, sourceEventId }, { signal, logger }) => {
    signal.throwIfAborted();

    await withTransaction(db, async (trx) => {
      const event = await findOutboxEventById(trx, {
        merchant_id: merchantId,
        event_id: sourceEventId,
      });

      if (event?.type !== "payment.succeeded") return;

      const capture = readCapturedPayment(event);
      if (!capture) {
        logger.warn({ merchantId, sourceEventId }, "Payment event has an invalid capture snapshot");
        return;
      }
      if (capture.capturedAt === null) {
        logger.warn({ merchantId, sourceEventId }, "Payment event has no provider capture time");
        return;
      }

      const rules = await listEnabledMoneyRulesByTrigger(trx, {
        merchant_id: event.merchant_id,
        trigger_type: event.type,
        occurred_at: capture.capturedAt,
      });

      for (const rule of rules) {
        signal.throwIfAborted();

        const definition = MoneyRuleDefinitionSchema.safeParse(rule.definition);
        if (!definition.success) {
          logger.warn({ merchantId, ruleId: rule.id }, "Money rule definition is invalid");
          continue;
        }
        if (definition.data.action.type !== "set_earmark") continue;

        const run = await queueMoneyRuleRun(trx, {
          merchant_id: event.merchant_id,
          rule_id: rule.id,
          source_event_id: event.id,
          occurred_at: capture.capturedAt,
        });
        if (!run) continue;

        const jobId = await queue.send(
          processMoneyRuleRunJob,
          {
            version: 1,
            merchantId: run.merchant_id,
            ruleId: run.rule_id,
            runId: run.id,
          },
          { transaction: trx },
        );
        if (jobId === null) throw new Error("Could not enqueue the money rule run.");
      }

      signal.throwIfAborted();
    });
  };
}
