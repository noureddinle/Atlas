import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { MoneyRuleSchema } from "./schemas.js";

export const MoneyRuleResponseSchema = z.strictObject({
  rule: MoneyRuleSchema,
});
export type MoneyRuleResponse = z.infer<typeof MoneyRuleResponseSchema>;

export const MoneyRuleListResponseSchema = pageSchema(MoneyRuleSchema);
export type MoneyRuleListResponse = z.infer<typeof MoneyRuleListResponseSchema>;
