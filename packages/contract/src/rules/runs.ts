import { z } from "zod";
import {
  BillingMinorAmountSchema,
  BillingPositiveMinorAmountSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";
import { MoneyRuleDefinitionSnapshotSchema, MoneyRuleNotificationTargetSchema } from "./schemas.js";

export const MoneyRuleRunStatusSchema = z.enum([
  "queued",
  "running",
  "succeeded",
  "skipped",
  "failed",
]);
export type MoneyRuleRunStatus = z.infer<typeof MoneyRuleRunStatusSchema>;

export const MoneyRuleRunSkipReasonSchema = z.enum([
  "rule_disabled",
  "rule_changed",
  "captured_before_activation",
  "capture_time_unavailable",
  "trigger_mismatch",
  "conditions_not_met",
  "daily_cap_exceeded",
  "insufficient_free_balance",
  "minimum_balance_not_met",
  "amount_rounds_to_zero",
  "rule_origin_event",
]);
export type MoneyRuleRunSkipReason = z.infer<typeof MoneyRuleRunSkipReasonSchema>;

export const MoneyRuleRunFailureCodeSchema = z.enum([
  "access_denied",
  "target_not_eligible",
  "invalid_configuration",
  "action_unavailable",
  "internal_error",
]);
export type MoneyRuleRunFailureCode = z.infer<typeof MoneyRuleRunFailureCodeSchema>;

export const MoneyRuleRunResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("earmark_updated"),
    earmarkId: UuidSchema,
    /** The amount added to the earmark. */
    amountMinor: BillingPositiveMinorAmountSchema,
  }),
  z.strictObject({
    type: z.literal("payout_requested"),
    /** The accepted payout request. The payout lifecycle tracks whether it was paid. */
    payoutId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
    feeMinor: BillingMinorAmountSchema,
  }),
  z.strictObject({
    type: z.literal("notification_queued"),
    target: MoneyRuleNotificationTargetSchema,
  }),
]);
export type MoneyRuleRunResult = z.infer<typeof MoneyRuleRunResultSchema>;

const MoneyRuleRunBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  ruleId: UuidSchema,
  /** Persist one run per rule and source UUID. Recovery reuses both IDs. */
  sourceEventId: UuidSchema,
  definition: MoneyRuleDefinitionSnapshotSchema,
  result: z.null(),
  skipReason: z.null(),
  failureCode: z.null(),
  startedAt: z.null(),
  completedAt: z.null(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const MoneyRuleRunSchema = z
  .discriminatedUnion("status", [
    MoneyRuleRunBaseSchema.extend({
      status: MoneyRuleRunStatusSchema.extract(["queued"]),
    }),
    MoneyRuleRunBaseSchema.extend({
      status: MoneyRuleRunStatusSchema.extract(["running"]),
      startedAt: TimestampSchema,
    }),
    MoneyRuleRunBaseSchema.extend({
      status: MoneyRuleRunStatusSchema.extract(["succeeded"]),
      startedAt: TimestampSchema,
      completedAt: TimestampSchema,
      result: MoneyRuleRunResultSchema,
    }),
    MoneyRuleRunBaseSchema.extend({
      status: MoneyRuleRunStatusSchema.extract(["skipped"]),
      startedAt: TimestampSchema.nullable(),
      completedAt: TimestampSchema,
      skipReason: MoneyRuleRunSkipReasonSchema,
    }),
    MoneyRuleRunBaseSchema.extend({
      status: MoneyRuleRunStatusSchema.extract(["failed"]),
      startedAt: TimestampSchema.nullable(),
      completedAt: TimestampSchema,
      failureCode: MoneyRuleRunFailureCodeSchema,
    }),
  ])
  .superRefine((run, ctx) => {
    if (run.status !== "succeeded") return;

    const expectedResult = {
      set_earmark: "earmark_updated",
      request_payout: "payout_requested",
      notify: "notification_queued",
    } as const;

    if (run.result.type !== expectedResult[run.definition.action.type]) {
      ctx.addIssue({
        code: "custom",
        path: ["result", "type"],
        message: "Run result must match the saved action",
      });
    }
  });
export type MoneyRuleRun = z.infer<typeof MoneyRuleRunSchema>;
