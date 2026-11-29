import { z } from "zod";
import {
  BillingMinorAmountSchema,
  BillingPositiveMinorAmountSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";
import { MoneyRuleRunSkipReasonSchema } from "./runs.js";
import { MoneyRuleActionTypeSchema, MoneyRuleNotificationTargetSchema } from "./schemas.js";

/** A scoped internal preview. The evaluator resolves the rule and source from storage. */
export const MoneyRulePreviewInputSchema = z.strictObject({
  merchantId: UuidSchema,
  ruleId: UuidSchema,
  /** Required for previews of rules based on an existing event. */
  sourceEventId: UuidSchema.optional(),
  /** Omission uses the evaluation clock. */
  evaluateAt: TimestampSchema.optional(),
});
export type MoneyRulePreviewInput = z.infer<typeof MoneyRulePreviewInputSchema>;

export const MoneyRuleActionPreviewSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["set_earmark"]),
    earmarkId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
  }),
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["request_payout"]),
    sourceAccountId: UuidSchema,
    recipientId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
    feeMinor: BillingMinorAmountSchema,
  }),
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["notify"]),
    target: MoneyRuleNotificationTargetSchema,
  }),
]);
export type MoneyRuleActionPreview = z.infer<typeof MoneyRuleActionPreviewSchema>;

const MoneyRulePreviewBaseSchema = z.strictObject({
  ruleId: UuidSchema,
  /** Preview eligibility is evaluated even while the rule is disabled. */
  enabled: z.boolean(),
  evaluatedAt: TimestampSchema,
  sourceEventId: UuidSchema.nullable(),
});

/** A preview describes the plan without reserving funds or creating a run. */
export const MoneyRulePreviewSchema = z.discriminatedUnion("outcome", [
  MoneyRulePreviewBaseSchema.extend({
    outcome: z.literal("would_execute"),
    plan: MoneyRuleActionPreviewSchema,
    skipReason: z.null(),
  }),
  MoneyRulePreviewBaseSchema.extend({
    outcome: z.literal("would_skip"),
    plan: MoneyRuleActionPreviewSchema.nullable(),
    skipReason: MoneyRuleRunSkipReasonSchema.exclude(["rule_disabled", "rule_changed"]),
  }),
]);
export type MoneyRulePreview = z.infer<typeof MoneyRulePreviewSchema>;
