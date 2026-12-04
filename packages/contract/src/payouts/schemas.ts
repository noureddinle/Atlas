import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema, PositiveMinorAmountSchema } from "../common/money.js";

export const PayoutStatusSchema = z.enum(["requested", "processing", "paid", "failed", "canceled"]);
export type PayoutStatus = z.infer<typeof PayoutStatusSchema>;

export const PayoutReturnReasonCodeSchema = z.enum([
  "account_closed",
  "invalid_destination",
  "compliance_rejected",
  "bank_returned",
]);
export type PayoutReturnReasonCode = z.infer<typeof PayoutReturnReasonCodeSchema>;

export const PayoutReturnSchema = z.strictObject({
  /** Full payout principal; Atlas retains the original fee. */
  amountMinor: PositiveMinorAmountSchema,
  /** Account actually credited, including Main fallback from a closing or closed pot. */
  creditedAccountId: UuidSchema,
  reasonCode: PayoutReturnReasonCodeSchema,
  returnedAt: TimestampSchema,
});
export type PayoutReturn = z.infer<typeof PayoutReturnSchema>;

export const PayoutSchema = z
  .strictObject({
    id: UuidSchema,
    merchantId: UuidSchema,
    sourceAccountId: UuidSchema,
    recipientId: UuidSchema,
    status: PayoutStatusSchema,
    amountMinor: PositiveMinorAmountSchema,
    feeMinor: MinorAmountSchema,
    currency: CurrencySchema,
    requestedAt: TimestampSchema,
    paidAt: TimestampSchema.nullable(),
    updatedAt: TimestampSchema,
    /** Missing on historical payout events; new responses supply this explicitly. */
    return: PayoutReturnSchema.nullable().default(null),
  })
  .refine(
    (payout) =>
      payout.return === null ||
      (payout.status === "paid" &&
        payout.paidAt !== null &&
        payout.return.amountMinor === payout.amountMinor &&
        Date.parse(payout.return.returnedAt) >= Date.parse(payout.paidAt)),
    {
      path: ["return"],
      message:
        "A return requires a paid payout, its full principal, and a timestamp on or after payment",
    },
  );
export type Payout = z.infer<typeof PayoutSchema>;
