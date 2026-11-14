import { z } from "zod";
import { AssistantJobResponseSchema } from "./responses.js";

/** Current authorized state, sent initially and whenever the job changes. */
export const AssistantJobSnapshotEventSchema = z.strictObject({
  type: z.literal("assistant.job.snapshot"),
  data: AssistantJobResponseSchema,
});

export type AssistantJobSnapshotEvent = z.infer<typeof AssistantJobSnapshotEventSchema>;

/** A subscription failure does not change the persisted job outcome. */
export const AssistantJobStreamErrorEventSchema = z.strictObject({
  type: z.literal("assistant.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type AssistantJobStreamErrorEvent = z.infer<typeof AssistantJobStreamErrorEventSchema>;

export const AssistantJobStreamEventSchema = z.discriminatedUnion("type", [
  AssistantJobSnapshotEventSchema,
  AssistantJobStreamErrorEventSchema,
]);

export type AssistantJobStreamEvent = z.infer<typeof AssistantJobStreamEventSchema>;
