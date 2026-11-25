import { z } from "zod";
import {
  BillingMinorAmountSchema,
  BillingPositiveMinorAmountSchema,
  pageSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";
import { MoneyRuleRunSchema, MoneyRuleRunSkipReasonSchema } from "./runs.js";
import { MoneyRuleNotificationTargetSchema, MoneyRuleSchema } from "./schemas.js";

export const MoneyRuleResponseSchema = z.strictObject({
  rule: MoneyRuleSchema,
});
export type MoneyRuleResponse = z.infer<typeof MoneyRuleResponseSchema>;

export const MoneyRuleListResponseSchema = pageSchema(MoneyRuleSchema);
export type MoneyRuleListResponse = z.infer<typeof MoneyRuleListResponseSchema>;

export const MoneyRuleRunListResponseSchema = pageSchema(MoneyRuleRunSchema);
export type MoneyRuleRunListResponse = z.infer<
  typeof MoneyRuleRunListResponseSchema
>;

export const MoneyRuleActionPreviewSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("set_earmark"),
    earmarkId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
  }),
  z.strictObject({
    type: z.literal("request_payout"),
    walletId: UuidSchema,
    accountId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
    feeMinor: BillingMinorAmountSchema,
  }),
  z.strictObject({
    type: z.literal("notify"),
    target: MoneyRuleNotificationTargetSchema,
  }),
]);
export type MoneyRuleActionPreview = z.infer<typeof MoneyRuleActionPreviewSchema>;

const MoneyRulePreviewBaseSchema = z.strictObject({
  ruleId: UuidSchema,
  enabled: z.boolean(),
  evaluatedAt: TimestampSchema,
  sourceEventId: UuidSchema.nullable(),
});

export const MoneyRulePreviewSchema = z.discriminatedUnion("outcome", [
  MoneyRulePreviewBaseSchema.extend({
    outcome: z.literal("would_execute"),
    plan: MoneyRuleActionPreviewSchema,
    skipReason: z.null(),
  }),
  MoneyRulePreviewBaseSchema.extend({
    outcome: z.literal("would_skip"),
    plan: MoneyRuleActionPreviewSchema.nullable(),
    skipReason: MoneyRuleRunSkipReasonSchema.exclude([
      "rule_disabled",
      "rule_changed",
    ]),
  }),
]);
export type MoneyRulePreview = z.infer<typeof MoneyRulePreviewSchema>;

export const DryRunMoneyRuleResponseSchema = z.strictObject({
  preview: MoneyRulePreviewSchema,
});
export type DryRunMoneyRuleResponse = z.infer<
  typeof DryRunMoneyRuleResponseSchema
>;