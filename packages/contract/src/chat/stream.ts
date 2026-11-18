import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { ChatRunResponseSchema } from "./responses.js";

/** Current authorized state, sent initially and whenever the run changes. */
export const ChatRunSnapshotEventSchema = z.strictObject({
  type: z.literal("chat.run.snapshot"),
  data: ChatRunResponseSchema,
});

export type ChatRunSnapshotEvent = z.infer<typeof ChatRunSnapshotEventSchema>;

/** Full provisional text for one processing attempt. */
export const ChatRunProgressEventSchema = z.strictObject({
  type: z.literal("chat.run.progress"),
  data: z.strictObject({
    chatRunId: UuidSchema,
    attempt: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    sequence: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    text: z.string().max(16_000),
  }),
});

export type ChatRunProgressEvent = z.infer<typeof ChatRunProgressEventSchema>;

export const ChatRunStreamErrorEventSchema = z.strictObject({
  type: z.literal("chat.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type ChatRunStreamErrorEvent = z.infer<typeof ChatRunStreamErrorEventSchema>;

export const ChatRunStreamEventSchema = z.discriminatedUnion("type", [
  ChatRunSnapshotEventSchema,
  ChatRunProgressEventSchema,
  ChatRunStreamErrorEventSchema,
]);

export type ChatRunStreamEvent = z.infer<typeof ChatRunStreamEventSchema>;
