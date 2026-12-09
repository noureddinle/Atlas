import { type MoneyRule, MoneyRuleDefinitionSchema, MoneyRuleSchema } from "@atlas/contract";
import type { StoredMoneyRule } from "@atlas/db";

export function toMoneyRuleDto(rule: StoredMoneyRule): MoneyRule {
  return MoneyRuleSchema.parse({
    ...MoneyRuleDefinitionSchema.parse(rule.definition),
    id: rule.id,
    merchantId: rule.merchant_id,
    enabled: rule.enabled,
    activatedAt: rule.activated_at?.toISOString() ?? null,
    createdAt: rule.created_at.toISOString(),
    updatedAt: rule.updated_at.toISOString(),
  });
}
