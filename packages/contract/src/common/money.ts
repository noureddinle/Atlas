import { z } from "zod";

/** JSON transports centimes as strings; bigint arithmetic belongs to shared/money. */
export const MinorAmountSchema = z.string().regex(/^(0|[1-9][0-9]*)$/);
export type MinorAmount = z.infer<typeof MinorAmountSchema>;

export const PositiveMinorAmountSchema = z.string().regex(/^[1-9][0-9]*$/);
export type PositiveMinorAmount = z.infer<typeof PositiveMinorAmountSchema>;

export const CurrencySchema = z.literal("MAD");
export type Currency = z.infer<typeof CurrencySchema>;
