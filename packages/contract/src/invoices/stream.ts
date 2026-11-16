import { z } from "zod";
import { InvoiceBalanceResponseSchema, InvoiceResponseSchema } from "./responses.js";

export const InvoiceStreamSnapshotSchema = InvoiceResponseSchema.extend(
  InvoiceBalanceResponseSchema.shape,
).refine(({ invoice, balance }) => invoice.totalMinor === balance.totalMinor, {
  message: "Invoice and balance totals must match",
  path: ["balance", "totalMinor"],
});

export type InvoiceStreamSnapshot = z.infer<typeof InvoiceStreamSnapshotSchema>;

/** Current authorized invoice and collection balance. */
export const InvoiceSnapshotEventSchema = z.strictObject({
  type: z.literal("invoice.snapshot"),
  data: InvoiceStreamSnapshotSchema,
});

export type InvoiceSnapshotEvent = z.infer<typeof InvoiceSnapshotEventSchema>;

export const InvoiceStreamErrorEventSchema = z.strictObject({
  type: z.literal("invoice.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type InvoiceStreamErrorEvent = z.infer<typeof InvoiceStreamErrorEventSchema>;

export const InvoiceStreamEventSchema = z.discriminatedUnion("type", [
  InvoiceSnapshotEventSchema,
  InvoiceStreamErrorEventSchema,
]);

export type InvoiceStreamEvent = z.infer<typeof InvoiceStreamEventSchema>;
