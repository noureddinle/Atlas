import type { z } from "zod";
import { MerchantParamsSchema, PaginationQuerySchema, UuidSchema } from "../common/index.js";

export const MoneyRuleParamsSchema = MerchantParamsSchema.extend({
  ruleId: UuidSchema,
});
export type MoneyRuleParams = z.infer<typeof MoneyRuleParamsSchema>;

export const ListMoneyRulesQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
});
export type ListMoneyRulesQuery = z.infer<typeof ListMoneyRulesQuerySchema>;
