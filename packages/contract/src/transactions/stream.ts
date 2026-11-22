import { z } from "zod";
import { MerchantModeParamsSchema } from "../common/params.js";

export const TransactionsChangedEventSchema = z.strictObject({
  type: z.literal("transactions.changed"),
  data: MerchantModeParamsSchema,
});
export type TransactionsChangedEvent = z.infer<
  typeof TransactionsChangedEventSchema
>;

export const TransactionsStreamErrorEventSchema = z.strictObject({
  type: z.literal("transactions.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});
export type TransactionsStreamErrorEvent = z.infer<
  typeof TransactionsStreamErrorEventSchema
>;

export const TransactionsStreamEventSchema = z.discriminatedUnion("type", [
  TransactionsChangedEventSchema,
  TransactionsStreamErrorEventSchema,
]);
export type TransactionsStreamEvent = z.infer<
  typeof TransactionsStreamEventSchema
>;