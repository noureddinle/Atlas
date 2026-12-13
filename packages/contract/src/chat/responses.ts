import { z } from "zod";
import { TimestampSchema, UuidSchema } from "../common/index.js";
import { ChatActionCardSchema, ChatCitationSchema, ChatRunFailureCodeSchema } from "./schemas.js";

export const ChatResponseSchema = z.strictObject({
  reply: z.string().min(1).max(16_000),
  citations: z.array(ChatCitationSchema).max(20),
  actions: z.array(ChatActionCardSchema).max(5),
});
export type ChatResponse = z.infer<typeof ChatResponseSchema>;

const ChatRunBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const ChatRunSchema = z.discriminatedUnion("status", [
  ChatRunBaseSchema.extend({
    status: z.literal("queued"),
    startedAt: z.null(),
    completedAt: z.null(),
    result: z.null(),
    failureCode: z.null(),
  }),
  ChatRunBaseSchema.extend({
    status: z.literal("running"),
    startedAt: TimestampSchema,
    completedAt: z.null(),
    result: z.null(),
    failureCode: z.null(),
  }),
  ChatRunBaseSchema.extend({
    status: z.literal("succeeded"),
    startedAt: TimestampSchema,
    completedAt: TimestampSchema,
    result: ChatResponseSchema,
    failureCode: z.null(),
  }),
  ChatRunBaseSchema.extend({
    status: z.literal("failed"),
    startedAt: TimestampSchema.nullable(),
    completedAt: TimestampSchema,
    result: z.null(),
    failureCode: ChatRunFailureCodeSchema,
  }),
]);
export type ChatRun = z.infer<typeof ChatRunSchema>;

export const ChatRunResponseSchema = z.strictObject({ run: ChatRunSchema });
export type ChatRunResponse = z.infer<typeof ChatRunResponseSchema>;

export const EnableChatMoneyRuleResponseSchema = z.strictObject({
  ruleId: UuidSchema,
  enabled: z.literal(true),
});
export type EnableChatMoneyRuleResponse = z.infer<typeof EnableChatMoneyRuleResponseSchema>;
