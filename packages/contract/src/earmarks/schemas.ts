import { z } from "zod";
import {
  CatalogueNameSchema,
  MinorAmountSchema,
  PositiveMinorAmountSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const EarmarkNameSchema = CatalogueNameSchema;
export type EarmarkName = z.infer<typeof EarmarkNameSchema>;

export const EarmarkSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  walletId: UuidSchema,
  name: EarmarkNameSchema,
  amountMinor: MinorAmountSchema,
  targetAmountMinor: PositiveMinorAmountSchema.nullable(),
  archivedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Earmark = z.infer<typeof EarmarkSchema>;
