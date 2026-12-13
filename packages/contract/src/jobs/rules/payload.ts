import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

export const ProcessMoneyRuleRunPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  ruleId: UuidSchema,
  runId: UuidSchema,
});

export type ProcessMoneyRuleRunPayload = z.infer<typeof ProcessMoneyRuleRunPayloadSchema>;

export const DispatchMoneyRuleRunsPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  sourceEventId: UuidSchema,
});

export type DispatchMoneyRuleRunsPayload = z.infer<typeof DispatchMoneyRuleRunsPayloadSchema>;
