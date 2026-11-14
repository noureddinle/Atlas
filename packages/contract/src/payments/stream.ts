import { z } from "zod";
import { PaymentResponseSchema } from "./responses.js";

/** Current authorized payment state, sent initially and when it changes. */
export const PaymentSnapshotEventSchema = z.strictObject({
  type: z.literal("payment.snapshot"),
  data: PaymentResponseSchema,
});

export type PaymentSnapshotEvent = z.infer<typeof PaymentSnapshotEventSchema>;

export const PaymentStreamErrorEventSchema = z.strictObject({
  type: z.literal("payment.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type PaymentStreamErrorEvent = z.infer<typeof PaymentStreamErrorEventSchema>;

export const PaymentStreamEventSchema = z.discriminatedUnion("type", [
  PaymentSnapshotEventSchema,
  PaymentStreamErrorEventSchema,
]);

export type PaymentStreamEvent = z.infer<typeof PaymentStreamEventSchema>;
