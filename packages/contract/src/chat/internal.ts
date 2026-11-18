import { z } from "zod";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { ChatResponseSchema } from "./responses.js";

export const ChatScopeSchema = z.strictObject({
  userId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  toolToken: z
    .string()
    .min(1)
    .max(2048)
    .regex(/^[!-~]+$/),
});
export type ChatScope = z.infer<typeof ChatScopeSchema>;

export const ChatGenerationDeltaEventSchema = z.strictObject({
  type: z.literal("chat.reply.delta"),
  data: z.strictObject({
    text: z.string().min(1).max(16_000),
  }),
});

export type ChatGenerationDeltaEvent = z.infer<typeof ChatGenerationDeltaEventSchema>;

export const ChatGenerationCompleteEventSchema = z.strictObject({
  type: z.literal("chat.reply.complete"),
  data: ChatResponseSchema,
});

export type ChatGenerationCompleteEvent = z.infer<typeof ChatGenerationCompleteEventSchema>;

export const ChatGenerationErrorEventSchema = z.strictObject({
  type: z.literal("chat.reply.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "chat_unavailable"]),
  }),
});

export type ChatGenerationErrorEvent = z.infer<typeof ChatGenerationErrorEventSchema>;

export const ChatGenerationEventSchema = z.discriminatedUnion("type", [
  ChatGenerationDeltaEventSchema,
  ChatGenerationCompleteEventSchema,
  ChatGenerationErrorEventSchema,
]);

export type ChatGenerationEvent = z.infer<typeof ChatGenerationEventSchema>;
