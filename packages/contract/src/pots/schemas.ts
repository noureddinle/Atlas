import { z } from "zod";
import {
  BillingPositiveMinorAmountSchema,
  CatalogueNameSchema,
  CurrencySchema,
  MinorAmountSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const PotNameSchema = CatalogueNameSchema;
export type PotName = z.infer<typeof PotNameSchema>;

export const PotStatusSchema = z.enum([
  "opening",
  "active",
  "failed",
  "closed",
]);
export type PotStatus = z.infer<typeof PotStatusSchema>;

export const PotBalanceSchema = z.strictObject({
  /** Funds available for a new transfer out. */
  availableMinor: MinorAmountSchema,

  /** Funds held for unfinished transfers out. */
  reservedMinor: MinorAmountSchema,
});
export type PotBalance = z.infer<typeof PotBalanceSchema>;

const PotBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  walletId: UuidSchema,
  name: PotNameSchema,
  currency: CurrencySchema,

  targetAmountMinor: BillingPositiveMinorAmountSchema.nullable(),

  closedAt: z.null(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const PotSchema = z.discriminatedUnion("status", [
  PotBaseSchema.extend({
    status: PotStatusSchema.exclude(["closed"]),
  }),
  PotBaseSchema.extend({
    status: PotStatusSchema.extract(["closed"]),
    closedAt: TimestampSchema,
  }),
]);
export type Pot = z.infer<typeof PotSchema>;