import type { ProcessMoneyRuleRunPayload } from "@atlas/contract";
import type { JobHandler } from "@atlas/infra";
import type { createMoneyRuleProcessor } from "./processing.js";

export function createMoneyRuleRunHandler(
  processor: ReturnType<typeof createMoneyRuleProcessor>,
): JobHandler<ProcessMoneyRuleRunPayload> {
  return async ({ merchantId, ruleId, runId }, { signal, logger }) => {
    const run = await processor.process(
      { merchant_id: merchantId, rule_id: ruleId, run_id: runId },
      signal,
    );

    if (!run) return;

    logger.info({ merchantId, ruleId, runId, status: run.status }, "Money rule run finished");
  };
}
