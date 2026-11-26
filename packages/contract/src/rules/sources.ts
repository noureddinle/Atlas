import { z } from "zod";
import { CalendarDateSchema, TimestampSchema, UuidSchema } from "../common/index.js";
import { MoneyRuleTriggerTypeSchema } from "./schemas.js";

const sourceFields = {
  id: UuidSchema,
  merchantId: UuidSchema,
  occurredAt: TimestampSchema,
  /** The worker skips sources attributable to a rule run. */
  originRuleRunId: UuidSchema.nullable(),
};

/** The scheduler persists one internal source per occurrence and reuses its UUID on retry. */
export const MoneyRuleSourceEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...sourceFields,
    /** id identifies the merchant's existing outbox event. */
    type: MoneyRuleTriggerTypeSchema.extract(["payment.succeeded", "payout.paid"]),
  }),
  z.strictObject({
    ...sourceFields,
    type: MoneyRuleTriggerTypeSchema.extract(["invoice.overdue"]),
    invoiceId: UuidSchema,
    /** Identify the overdue occurrence by invoice and due time. */
    dueAt: TimestampSchema,
  }),
  z.strictObject({
    ...sourceFields,
    type: MoneyRuleTriggerTypeSchema.extract(["balance.above"]),
    /** Save the crossing and advance the rule's observed balance in the same transaction. */
    ruleId: UuidSchema,
  }),
  z.strictObject({
    ...sourceFields,
    type: MoneyRuleTriggerTypeSchema.extract(["schedule.weekly"]),
    ruleId: UuidSchema,
    /** One occurrence per rule and local scheduled date, including on clock changes. */
    scheduledDate: CalendarDateSchema,
  }),
]);
export type MoneyRuleSourceEvent = z.infer<typeof MoneyRuleSourceEventSchema>;
