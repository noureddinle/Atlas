import { z } from "zod";
import { RefundResponseSchema } from "./responses.js";

/** Current authorized refund state, sent initially and when it changes. */
export const RefundSnapshotEventSchema = z.strictObject({
  type: z.literal("refund.snapshot"),
  data: RefundResponseSchema,
});
export type RefundSnapshotEvent = z.infer<typeof RefundSnapshotEventSchema>;

export const RefundStreamErrorEventSchema = z.strictObject({
  type: z.literal("refund.stream.error"),
  data: z.strictObject({ code: z.enum(["access_denied", "stream_unavailable"]) }),
});
export type RefundStreamErrorEvent = z.infer<typeof RefundStreamErrorEventSchema>;

export const RefundStreamEventSchema = z.discriminatedUnion("type", [
  RefundSnapshotEventSchema,
  RefundStreamErrorEventSchema,
]);
export type RefundStreamEvent = z.infer<typeof RefundStreamEventSchema>;
