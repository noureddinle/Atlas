import { z } from "zod";
import {
  BillingMinorAmountSchema,
  BillingPositiveMinorAmountSchema,
  CatalogueNameSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const MoneyRuleNameSchema = CatalogueNameSchema;
export type MoneyRuleName = z.infer<typeof MoneyRuleNameSchema>;

export const MoneyRuleTriggerTypeSchema = z.enum([
  "payment.succeeded",
  "payout.paid",
  "invoice.overdue",
  "balance.above",
  "schedule.weekly",
]);
export type MoneyRuleTriggerType = z.infer<typeof MoneyRuleTriggerTypeSchema>;

export const MoneyRuleActionTypeSchema = z.enum([
  "set_earmark",
  "request_payout",
  "notify",
]);
export type MoneyRuleActionType = z.infer<typeof MoneyRuleActionTypeSchema>;

export const MoneyRuleBasisPointsSchema = z.number().int().min(1).max(10_000);
export type MoneyRuleBasisPoints = z.infer<typeof MoneyRuleBasisPointsSchema>;

export const MoneyRuleAllocationSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("fixed"),
    amountMinor: BillingPositiveMinorAmountSchema,
  }),
  z.strictObject({
    type: z.literal("percentage"),
    basisPoints: MoneyRuleBasisPointsSchema,
  }),
]);
export type MoneyRuleAllocation = z.infer<typeof MoneyRuleAllocationSchema>;

export const MoneyRuleNotificationTargetSchema = z.discriminatedUnion("channel", [
  z.strictObject({
    channel: z.literal("email"),
    userId: UuidSchema,
  }),
  z.strictObject({
    channel: z.literal("webhook"),
    endpointId: UuidSchema,
  }),
]);
export type MoneyRuleNotificationTarget = z.infer<typeof MoneyRuleNotificationTargetSchema>;

export const MoneyRuleActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["set_earmark"]),
    earmarkId: UuidSchema,
    allocation: MoneyRuleAllocationSchema,
  }),
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["request_payout"]),
    walletId: UuidSchema,
    accountId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
    minimumBalanceMinor: BillingMinorAmountSchema,
  }),
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["notify"]),
    target: MoneyRuleNotificationTargetSchema,
  }),
]);
export type MoneyRuleAction = z.infer<typeof MoneyRuleActionSchema>;

export const MoneyRuleTimeZoneSchema = z.string().min(1).max(100).refine(
  (value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  },
  "Unsupported time zone",
);
export type MoneyRuleTimeZone = z.infer<typeof MoneyRuleTimeZoneSchema>;

export const MoneyRuleTriggerSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: MoneyRuleTriggerTypeSchema.extract(["payment.succeeded"]),
    walletId: UuidSchema.optional(),
    minimumAmountMinor: BillingMinorAmountSchema.optional(),
  }),
  z.strictObject({
    type: MoneyRuleTriggerTypeSchema.extract(["payout.paid"]),
    walletId: UuidSchema.optional(),
    minimumAmountMinor: BillingMinorAmountSchema.optional(),
  }),
  z.strictObject({
    type: MoneyRuleTriggerTypeSchema.extract(["invoice.overdue"]),
    customerId: UuidSchema.optional(),
    minimumRemainingMinor: BillingMinorAmountSchema.optional(),
  }),
  z.strictObject({
    type: MoneyRuleTriggerTypeSchema.extract(["balance.above"]),
    walletId: UuidSchema,
    thresholdMinor: BillingMinorAmountSchema,
  }),
  z.strictObject({
    type: MoneyRuleTriggerTypeSchema.extract(["schedule.weekly"]),
    dayOfWeek: z.number().int().min(1).max(7),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
    timeZone: MoneyRuleTimeZoneSchema,
  }),
]);
export type MoneyRuleTrigger = z.infer<typeof MoneyRuleTriggerSchema>;

export const MoneyRuleDefinitionSchema = z
  .strictObject({
    name: MoneyRuleNameSchema,
    trigger: MoneyRuleTriggerSchema,
    action: MoneyRuleActionSchema,
    dailyAmountCapMinor: BillingPositiveMinorAmountSchema.nullable(),
  })
  .superRefine((rule, ctx) => {
    if (rule.action.type === "request_payout" && rule.dailyAmountCapMinor === null) {
      ctx.addIssue({
        code: "custom",
        path: ["dailyAmountCapMinor"],
        message: "Payout rules require an explicit daily amount cap",
      });
    }

    if (
      rule.action.type === "set_earmark" &&
      rule.action.allocation.type === "percentage" &&
      rule.trigger.type !== "payment.succeeded"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["action", "allocation"],
        message: "Percentage earmarks require a payment.succeeded trigger",
      });
    }
  });
export type MoneyRuleDefinition = z.infer<typeof MoneyRuleDefinitionSchema>;

export const MoneyRuleCreatorSchema = z.strictObject({
  kind: z.enum(["user", "api_key"]),
  id: UuidSchema,
});
export type MoneyRuleCreator = z.infer<typeof MoneyRuleCreatorSchema>;

export const MoneyRuleSchema = MoneyRuleDefinitionSchema.safeExtend({
  id: UuidSchema,
  merchantId: UuidSchema,
  enabled: z.boolean(),
  createdBy: MoneyRuleCreatorSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type MoneyRule = z.infer<typeof MoneyRuleSchema>;