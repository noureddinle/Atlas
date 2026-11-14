import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { AssistantJobResponseSchema } from "./responses.js";

/** Current authorized state, sent initially and whenever the job changes. */
export const AssistantJobSnapshotEventSchema = z.strictObject({
  type: z.literal("assistant.job.snapshot"),
  data: AssistantJobResponseSchema,
});

export type AssistantJobSnapshotEvent = z.infer<typeof AssistantJobSnapshotEventSchema>;

/** Full provisional text for one processing attempt. */
export const AssistantJobProgressEventSchema = z.strictObject({
  type: z.literal("assistant.job.progress"),
  data: z.strictObject({
    assistantJobId: UuidSchema,
    attempt: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    sequence: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    text: z.string().max(16_000),
  }),
});

export type AssistantJobProgressEvent = z.infer<
  typeof AssistantJobProgressEventSchema
>;

export const AssistantJobStreamErrorEventSchema = z.strictObject({
  type: z.literal("assistant.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type AssistantJobStreamErrorEvent = z.infer<typeof AssistantJobStreamErrorEventSchema>;

export const AssistantJobStreamEventSchema = z.discriminatedUnion("type", [
  AssistantJobSnapshotEventSchema,
  AssistantJobProgressEventSchema,
  AssistantJobStreamErrorEventSchema,
]);

export type AssistantJobStreamEvent = z.infer<typeof AssistantJobStreamEventSchema>;
