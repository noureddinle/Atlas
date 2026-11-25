import { z } from "zod";
import {
  MerchantParamsSchema,
  PaginationQuerySchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";
import {
  MoneyRuleActionTypeSchema,
  MoneyRuleDefinitionSchema,
  MoneyRuleTriggerTypeSchema,
} from "./schemas.js";
import { MoneyRuleRunStatusSchema } from "./runs.js";

export const MoneyRuleParamsSchema = MerchantParamsSchema.extend({
  ruleId: UuidSchema,
});
export type MoneyRuleParams = z.infer<typeof MoneyRuleParamsSchema>;

export const CreateMoneyRuleBodySchema = MoneyRuleDefinitionSchema;
export type CreateMoneyRuleBody = z.infer<typeof CreateMoneyRuleBodySchema>;

export const UpdateMoneyRuleBodySchema = z
  .strictObject(MoneyRuleDefinitionSchema.shape)
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one money rule field",
  );
export type UpdateMoneyRuleBody = z.infer<typeof UpdateMoneyRuleBodySchema>;

export const ListMoneyRulesQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  enabled: z.enum(["true", "false"]).optional(),
  trigger: MoneyRuleTriggerTypeSchema.optional(),
  action: MoneyRuleActionTypeSchema.optional(),
});
export type ListMoneyRulesQuery = z.infer<typeof ListMoneyRulesQuerySchema>;

export const ListMoneyRuleRunsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  status: MoneyRuleRunStatusSchema.optional(),
});
export type ListMoneyRuleRunsQuery = z.infer<typeof ListMoneyRuleRunsQuerySchema>;

export const DryRunMoneyRuleBodySchema = z.strictObject({
  /** Required for event-based triggers; the service loads the scoped event. */
  sourceEventId: UuidSchema.optional(),

  /** Omission uses the server's current time. */
  evaluateAt: TimestampSchema.optional(),
});
export type DryRunMoneyRuleBody = z.infer<typeof DryRunMoneyRuleBodySchema>;