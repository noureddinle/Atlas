import { type Static, Type } from "@sinclair/typebox";

/** JSON transports centimes as strings; bigint arithmetic belongs to shared/money. */
export const MinorAmountSchema = Type.String({ pattern: "^(0|[1-9][0-9]*)$" });
export type MinorAmount = Static<typeof MinorAmountSchema>;
export const PositiveMinorAmountSchema = Type.String({ pattern: "^[1-9][0-9]*$" });
export type PositiveMinorAmount = Static<typeof PositiveMinorAmountSchema>;
export const CurrencySchema = Type.Literal("MAD");
export type Currency = Static<typeof CurrencySchema>;
