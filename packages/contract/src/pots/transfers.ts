import { z } from "zod";
import {
  BillingPositiveMinorAmountSchema,
  CurrencySchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const PotTransferDirectionSchema = z.enum(["in", "out"]);
export type PotTransferDirection = z.infer<typeof PotTransferDirectionSchema>;

export const PotTransferStatusSchema = z.enum([
  "pending",
  "processing",
  "succeeded",
  "failed",
  "canceled",
]);
export type PotTransferStatus = z.infer<typeof PotTransferStatusSchema>;

export const PotTransferFailureCodeSchema = z.enum([
  "wallet_not_eligible",
  "pot_not_eligible",
  "limits_exceeded",
  "provider_rejected",
  "transfer_failed",
]);
export type PotTransferFailureCode = z.infer<
  typeof PotTransferFailureCodeSchema
>;

const PotTransferBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  walletId: UuidSchema,
  potId: UuidSchema,
  direction: PotTransferDirectionSchema,
  amountMinor: BillingPositiveMinorAmountSchema,
  currency: CurrencySchema,
  failureCode: z.null(),
  startedAt: z.null(),
  completedAt: z.null(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const PotTransferSchema = z.discriminatedUnion("status", [
  PotTransferBaseSchema.extend({
    status: PotTransferStatusSchema.extract(["pending"]),
  }),

  PotTransferBaseSchema.extend({
    status: PotTransferStatusSchema.extract(["processing"]),
    startedAt: TimestampSchema,
  }),

  PotTransferBaseSchema.extend({
    status: PotTransferStatusSchema.extract(["succeeded"]),
    startedAt: TimestampSchema,
    completedAt: TimestampSchema,
  }),

  PotTransferBaseSchema.extend({
    status: PotTransferStatusSchema.extract(["failed"]),
    startedAt: TimestampSchema.nullable(),
    completedAt: TimestampSchema,
    failureCode: PotTransferFailureCodeSchema,
  }),

  PotTransferBaseSchema.extend({
    status: PotTransferStatusSchema.extract(["canceled"]),
    completedAt: TimestampSchema,
  }),
]);
export type PotTransfer = z.infer<typeof PotTransferSchema>;