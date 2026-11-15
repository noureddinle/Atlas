import { z } from "zod";
import { PayoutResponseSchema } from "./responses.js";

/** Current authorized payout state, sent initially and when it changes. */
export const PayoutSnapshotEventSchema = z.strictObject({
  type: z.literal("payout.snapshot"),
  data: PayoutResponseSchema,
});
export type PayoutSnapshotEvent = z.infer<typeof PayoutSnapshotEventSchema>;

export const PayoutStreamErrorEventSchema = z.strictObject({
  type: z.literal("payout.stream.error"),
  data: z.strictObject({ code: z.enum(["access_denied", "stream_unavailable"]) }),
});
export type PayoutStreamErrorEvent = z.infer<typeof PayoutStreamErrorEventSchema>;

export const PayoutStreamEventSchema = z.discriminatedUnion("type", [
  PayoutSnapshotEventSchema,
  PayoutStreamErrorEventSchema,
]);
export type PayoutStreamEvent = z.infer<typeof PayoutStreamEventSchema>;
