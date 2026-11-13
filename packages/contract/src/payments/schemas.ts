import { paymentStatuses } from "@software/shared";
import { z } from "zod";

export const PaymentStatusSchema = z.enum(paymentStatuses);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { SequenceIdSchema, UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";

export const PaymentSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  walletId: UuidSchema,
  customerId: UuidSchema.nullable().optional(),
  paymentLinkId: UuidSchema.nullable(),
  invoiceId: UuidSchema.nullable().optional(),
  mode: EnvironmentModeSchema,
  status: PaymentStatusSchema,
  amountMinor: PositiveMinorAmountSchema,
  amountRefundedMinor: MinorAmountSchema,
  currency: CurrencySchema,
  orderRef: z.string().min(1).max(200),
  failureCode: z.string().min(1).max(64).nullable(),
  succeededAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  version: z.number().int().nonnegative(),
});
export type Payment = z.infer<typeof PaymentSchema>;

export const PaymentEventSchema = z.strictObject({
  id: SequenceIdSchema,
  paymentId: UuidSchema,
  fromStatus: PaymentStatusSchema.nullable(),
  toStatus: PaymentStatusSchema,
  createdAt: TimestampSchema,
});
export type PaymentEvent = z.infer<typeof PaymentEventSchema>;
