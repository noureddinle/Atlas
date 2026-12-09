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

export const MoneyRuleActionTypeSchema = z.enum(["set_earmark", "request_payout", "notify"]);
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
    /** Apply to the captured payment amount in centimes, before settlement fees. Round down. */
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
    /** Amount to add. The earmark target remains informational. */
    allocation: MoneyRuleAllocationSchema,
  }),
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["request_payout"]),
    /** Main or pot account funding the payout. */
    sourceAccountId: UuidSchema,
    /** An active recipient of the same merchant. The action preserves earmarks. */
    recipientId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
    /** Minimum source account balance to keep after the payout principal and Atlas fee. */
    minimumBalanceMinor: BillingMinorAmountSchema,
  }),
  z.strictObject({
    type: MoneyRuleActionTypeSchema.extract(["notify"]),
    target: MoneyRuleNotificationTargetSchema,
  }),
]);
export type MoneyRuleAction = z.infer<typeof MoneyRuleActionSchema>;

export const MoneyRuleTimeZoneSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Unsupported time zone");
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
    /** Establish a baseline on first observation. Fire on a crossing from at or below to above. */
    thresholdMinor: BillingMinorAmountSchema,
  }),
  z.strictObject({
    type: MoneyRuleTriggerTypeSchema.extract(["schedule.weekly"]),
    /** ISO weekday, Monday = 1 and Sunday = 7. */
    dayOfWeek: z.number().int().min(1).max(7),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
    /** Use the first occurrence of a repeated local time, or the next valid time in a gap. */
    timeZone: MoneyRuleTimeZoneSchema,
  }),
]);
export type MoneyRuleTrigger = z.infer<typeof MoneyRuleTriggerSchema>;

const MoneyRuleDefinitionV1Schema = z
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

export const MoneyRuleDefinitionSchema = MoneyRuleDefinitionV1Schema;
export type MoneyRuleDefinition = z.infer<typeof MoneyRuleDefinitionSchema>;

export const MoneyRuleDefinitionSnapshotSchema = MoneyRuleDefinitionV1Schema.safeExtend({
  version: z.literal(1),
});
export type MoneyRuleDefinitionSnapshot = z.infer<typeof MoneyRuleDefinitionSnapshotSchema>;

export const MoneyRuleSchema = MoneyRuleDefinitionSchema.safeExtend({
  id: UuidSchema,
  merchantId: UuidSchema,
  enabled: z.boolean(),
  activatedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type MoneyRule = z.infer<typeof MoneyRuleSchema>;
