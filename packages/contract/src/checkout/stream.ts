import { z } from "zod";
import { PublicCheckoutSessionResponseSchema } from "./responses.js";

export const PublicCheckoutSnapshotEventSchema = z.strictObject({
  type: z.literal("checkout.snapshot"),
  data: PublicCheckoutSessionResponseSchema,
});

export type PublicCheckoutSnapshotEvent = z.infer<typeof PublicCheckoutSnapshotEventSchema>;

export const PublicCheckoutStreamErrorEventSchema = z.strictObject({
  type: z.literal("checkout.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type PublicCheckoutStreamErrorEvent = z.infer<typeof PublicCheckoutStreamErrorEventSchema>;

export const PublicCheckoutStreamEventSchema = z.discriminatedUnion("type", [
  PublicCheckoutSnapshotEventSchema,
  PublicCheckoutStreamErrorEventSchema,
]);

export type PublicCheckoutStreamEvent = z.infer<typeof PublicCheckoutStreamEventSchema>;
