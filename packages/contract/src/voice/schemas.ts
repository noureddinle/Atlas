import { z } from "zod";
import { AssistantChatResponseSchema } from "../assistant/responses.js";

export const VoiceTurnIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
export type VoiceTurnId = z.infer<typeof VoiceTurnIdSchema>;

export const VoiceLanguageSchema = z.string().regex(/^[a-z]{2,3}$/);
export type VoiceLanguage = z.infer<typeof VoiceLanguageSchema>;

export const VoiceTokenSchema = z
  .string()
  .min(1)
  .max(4096)
  .regex(/^[\x21-\x7E]+$/);
export type VoiceToken = z.infer<typeof VoiceTokenSchema>;

export const VoiceAuthenticationEventSchema = z.strictObject({
  type: z.literal("authenticate"),
  token: VoiceTokenSchema,
});
export type VoiceAuthenticationEvent = z.infer<typeof VoiceAuthenticationEventSchema>;

export const VoiceStartEventSchema = z.strictObject({
  type: z.literal("start"),
  turn_id: VoiceTurnIdSchema,
  language: VoiceLanguageSchema.nullable().optional(),
});
export type VoiceStartEvent = z.infer<typeof VoiceStartEventSchema>;

export const VoiceCommitEventSchema = z.strictObject({
  type: z.literal("commit"),
  turn_id: VoiceTurnIdSchema,
});
export type VoiceCommitEvent = z.infer<typeof VoiceCommitEventSchema>;

export const VoiceCancelEventSchema = z.strictObject({
  type: z.literal("cancel"),
  turn_id: VoiceTurnIdSchema,
});
export type VoiceCancelEvent = z.infer<typeof VoiceCancelEventSchema>;

export const VoiceClientEventSchema = z.discriminatedUnion("type", [
  VoiceStartEventSchema,
  VoiceCommitEventSchema,
  VoiceCancelEventSchema,
]);
export type VoiceClientEvent = z.infer<typeof VoiceClientEventSchema>;

export const VoiceStartedEventSchema = z.strictObject({
  type: z.literal("started"),
  turn_id: VoiceTurnIdSchema,
});
export type VoiceStartedEvent = z.infer<typeof VoiceStartedEventSchema>;

export const VoiceTranscriptEventSchema = z.strictObject({
  type: z.literal("transcript"),
  turn_id: VoiceTurnIdSchema,
  text: z.string().min(1),
});
export type VoiceTranscriptEvent = z.infer<typeof VoiceTranscriptEventSchema>;

export const VoiceReplyDeltaEventSchema = z.strictObject({
  type: z.literal("reply_delta"),
  turn_id: VoiceTurnIdSchema,
  text: z.string().min(1),
});
export type VoiceReplyDeltaEvent = z.infer<typeof VoiceReplyDeltaEventSchema>;

export const VoiceReplyDoneEventSchema = z.strictObject({
  type: z.literal("reply_done"),
  turn_id: VoiceTurnIdSchema,
  ...AssistantChatResponseSchema.shape,
});
export type VoiceReplyDoneEvent = z.infer<typeof VoiceReplyDoneEventSchema>;

export const VoiceCancelledEventSchema = z.strictObject({
  type: z.literal("cancelled"),
  turn_id: VoiceTurnIdSchema,
});
export type VoiceCancelledEvent = z.infer<typeof VoiceCancelledEventSchema>;

export const VoiceErrorEventSchema = z.strictObject({
  type: z.literal("error"),
  turn_id: VoiceTurnIdSchema.nullable().optional(),
  code: z.enum([
    "invalid_event",
    "invalid_state",
    "invalid_audio",
    "empty_transcript",
    "transcription_failed",
    "generation_failed",
    "internal_error",
  ]),
  message: z.string().min(1).max(256),
});
export type VoiceErrorEvent = z.infer<typeof VoiceErrorEventSchema>;

export const VoiceServerEventSchema = z.discriminatedUnion("type", [
  VoiceStartedEventSchema,
  VoiceTranscriptEventSchema,
  VoiceReplyDeltaEventSchema,
  VoiceReplyDoneEventSchema,
  VoiceCancelledEventSchema,
  VoiceErrorEventSchema,
]);
export type VoiceServerEvent = z.infer<typeof VoiceServerEventSchema>;
