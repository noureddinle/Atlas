import {
  type MoneyRuleResponse,
  MoneyRuleResponseSchema,
  moneyRulesContract,
} from "@atlas/contract";
import {
  appendAuditLog,
  type DatabaseClient,
  disableMoneyRule,
  findMoneyRuleById,
  type MoneyRuleTarget,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMoneyRuleWrite, requireMoneyRuleActor } from "./access.js";
import { toMoneyRuleDto } from "./mappers.js";
import { parseMoneyRuleId } from "./validation.js";

export interface MoneyRulesWriteServiceOptions {
  db: DatabaseClient;
}

export function createMoneyRulesWriteService({ db }: MoneyRulesWriteServiceOptions) {
  async function disable(
    context: AuthContext | null,
    ruleId: string,
    key: string,
  ): Promise<MoneyRuleResponse> {
    const access = requireMoneyRuleActor(context, "disable");
    const target: MoneyRuleTarget = { ...access.scope, rule_id: parseMoneyRuleId(ruleId) };
    const route = moneyRulesContract.disable;

    return executeIdempotently<MoneyRuleResponse>({
      db,
      scope: access.scope,
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", target.merchant_id)
        .replace(":ruleId", target.rule_id),
      body: {},
      responseCode: 200,
      responseSchema: MoneyRuleResponseSchema,
      authorize: (trx) => authorizeMoneyRuleWrite(trx, access),
      execute: async (trx) => {
        const disabled = await disableMoneyRule(trx, target);
        if (disabled) {
          await appendAuditLog(trx, {
            ...access.scope,
            actor: access.actor,
            action: "money_rule.disabled",
            target: { kind: "money_rule", id: disabled.id },
          });
          return { rule: toMoneyRuleDto(disabled) };
        }

        const rule = await findMoneyRuleById(trx, target);
        if (!rule) throw new AppError("not_found", "Money rule not found.");
        return { rule: toMoneyRuleDto(rule) };
      },
    });
  }

  return { disable };
}