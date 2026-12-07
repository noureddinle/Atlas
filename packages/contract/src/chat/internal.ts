import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { ChatBodySchema } from "./requests.js";
import { ChatResponseSchema } from "./responses.js";

export const ChatScopeSchema = z.strictObject({
  userId: UuidSchema,
  merchantId: UuidSchema,
  toolToken: z
    .string()
    .min(1)
    .max(2048)
    .regex(/^[!-~]+$/),
});
export type ChatScope = z.infer<typeof ChatScopeSchema>;

export const ChatWorkerLeaseSchema = z.strictObject({
  merchantId: UuidSchema,
  chatRunId: UuidSchema,
  leaseToken: UuidSchema,
});
export type ChatWorkerLease = z.infer<typeof ChatWorkerLeaseSchema>;

export const ChatWorkerStartResponseSchema = ChatBodySchema.extend({
  scope: ChatScopeSchema,
});
export type ChatWorkerStartResponse = z.infer<typeof ChatWorkerStartResponseSchema>;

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
