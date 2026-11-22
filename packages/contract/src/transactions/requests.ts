import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import { PaymentStatusSchema } from "../payments/schemas.js";
import { PayoutStatusSchema } from "../payouts/schemas.js";
import { RefundStatusSchema } from "../refunds/schemas.js";
import { TransactionKindSchema } from "./schemas.js";

const statusSchemas = {
  payment: PaymentStatusSchema,
  refund: RefundStatusSchema,
  payout: PayoutStatusSchema,
};

export const TransactionParamsSchema = MerchantModeParamsSchema.extend({
  kind: TransactionKindSchema,
  resourceId: UuidSchema,
});
export type TransactionParams = z.infer<typeof TransactionParamsSchema>;

export const ListTransactionsQuerySchema = PaginationQuerySchema.extend({
  kind: TransactionKindSchema.optional(),
  walletId: UuidSchema.optional(),
  status: z
    .union([
      PaymentStatusSchema,
      RefundStatusSchema,
      PayoutStatusSchema,
    ])
    .optional(),

  /** Inclusive creation-time lower bound. */
  createdFrom: TimestampSchema.optional(),

  /** Exclusive creation-time upper bound. */
  createdBefore: TimestampSchema.optional(),
}).superRefine((query, context) => {
  if (
    query.kind !== undefined &&
    query.status !== undefined &&
    !statusSchemas[query.kind].safeParse(query.status).success
  ) {
    context.addIssue({
      code: "custom",
      path: ["status"],
      message: "Status must be valid for the selected transaction kind.",
    });
  }

  if (
    query.createdFrom !== undefined &&
    query.createdBefore !== undefined &&
    Date.parse(query.createdFrom) >= Date.parse(query.createdBefore)
  ) {
    context.addIssue({
      code: "custom",
      path: ["createdBefore"],
      message: "createdBefore must be later than createdFrom.",
    });
  }
});
export type ListTransactionsQuery = z.infer<
  typeof ListTransactionsQuerySchema
>;