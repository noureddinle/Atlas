import { z } from "zod";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { AssistantChatResponseSchema } from "./responses.js";

export const AssistantScopeSchema = z.strictObject({
  userId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  toolToken: z
    .string()
    .min(1)
    .max(2048)
    .regex(/^[!-~]+$/),
});
export type AssistantScope = z.infer<typeof AssistantScopeSchema>;

export const AssistantGenerationDeltaEventSchema = z.strictObject({
  type: z.literal("assistant.reply.delta"),
  data: z.strictObject({
    text: z.string().min(1).max(16_000),
  }),
});

export type AssistantGenerationDeltaEvent = z.infer<
  typeof AssistantGenerationDeltaEventSchema
>;

export const AssistantGenerationCompleteEventSchema = z.strictObject({
  type: z.literal("assistant.reply.complete"),
  data: AssistantChatResponseSchema,
});

export type AssistantGenerationCompleteEvent = z.infer<
  typeof AssistantGenerationCompleteEventSchema
>;

export const AssistantGenerationErrorEventSchema = z.strictObject({
  type: z.literal("assistant.reply.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "assistant_unavailable"]),
  }),
});

export type AssistantGenerationErrorEvent = z.infer<
  typeof AssistantGenerationErrorEventSchema
>;

export const AssistantGenerationEventSchema = z.discriminatedUnion("type", [
  AssistantGenerationDeltaEventSchema,
  AssistantGenerationCompleteEventSchema,
  AssistantGenerationErrorEventSchema,
]);

export type AssistantGenerationEvent = z.infer<
  typeof AssistantGenerationEventSchema
>;