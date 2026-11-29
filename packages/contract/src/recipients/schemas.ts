import { z } from "zod";
import {
  DisplayNameSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const RecipientStatusSchema = z.enum([
  "pending_confirmation",
  "active",
  "disabled",
]);
export type RecipientStatus = z.infer<typeof RecipientStatusSchema>;

const RecipientBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  displayName: DisplayNameSchema,
  holderName: DisplayNameSchema,
  bankName: DisplayNameSchema.nullable(),
  ribLast4: z.string().regex(/^[0-9]{4}$/),

  confirmedAt: z.null(),
  disabledAt: z.null(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const RecipientSchema = z.discriminatedUnion("status", [
  RecipientBaseSchema.extend({
    status: RecipientStatusSchema.extract(["pending_confirmation"]),
  }),

  RecipientBaseSchema.extend({
    status: RecipientStatusSchema.extract(["active"]),
    confirmedAt: TimestampSchema,
  }),

  RecipientBaseSchema.extend({
    status: RecipientStatusSchema.extract(["disabled"]),
    confirmedAt: TimestampSchema.nullable(),
    disabledAt: TimestampSchema,
  }),
]);
export type Recipient = z.infer<typeof RecipientSchema>;