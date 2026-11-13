import { z } from "zod";
import { EnvironmentModeSchema, TimestampSchema, UuidSchema } from "../common/index.js";
import {
  AssistantActionCardSchema,
  AssistantCitationSchema,
  AssistantJobFailureCodeSchema,
} from "./schemas.js";

export const AssistantChatResponseSchema = z.strictObject({
  reply: z.string().min(1).max(16_000),
  citations: z.array(AssistantCitationSchema).max(20),
  actions: z.array(AssistantActionCardSchema).max(5),
});
export type AssistantChatResponse = z.infer<typeof AssistantChatResponseSchema>;

const AssistantJobBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const AssistantJobSchema = z.discriminatedUnion("status", [
  AssistantJobBaseSchema.extend({
    status: z.literal("queued"),
    startedAt: z.null(),
    completedAt: z.null(),
    result: z.null(),
    failureCode: z.null(),
  }),
  AssistantJobBaseSchema.extend({
    status: z.literal("running"),
    startedAt: TimestampSchema,
    completedAt: z.null(),
    result: z.null(),
    failureCode: z.null(),
  }),
  AssistantJobBaseSchema.extend({
    status: z.literal("succeeded"),
    startedAt: TimestampSchema,
    completedAt: TimestampSchema,
    result: AssistantChatResponseSchema,
    failureCode: z.null(),
  }),
  AssistantJobBaseSchema.extend({
    status: z.literal("failed"),
    startedAt: TimestampSchema.nullable(),
    completedAt: TimestampSchema,
    result: z.null(),
    failureCode: AssistantJobFailureCodeSchema,
  }),
]);
export type AssistantJob = z.infer<typeof AssistantJobSchema>;

export const AssistantJobResponseSchema = z.strictObject({ job: AssistantJobSchema });
export type AssistantJobResponse = z.infer<typeof AssistantJobResponseSchema>;
