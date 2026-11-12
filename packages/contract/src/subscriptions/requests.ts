import { z } from "zod";
import {
  BillingQuantitySchema,
  CurrencySchema,
  MerchantModeParamsSchema,
  PaginationQuerySchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";
import { InvoiceStatusSchema } from "../invoices/index.js";
import { SubscriptionMetadataSchema, SubscriptionStatusSchema } from "./schemas.js";

export const SubscriptionParamsSchema = MerchantModeParamsSchema.extend({
  subscriptionId: UuidSchema,
});
export type SubscriptionParams = z.infer<typeof SubscriptionParamsSchema>;
/** The service derives the first period and invoice schedule from the selected recurring price. */
export const CreateSubscriptionBodySchema = z.strictObject({
  customerId: UuidSchema,
  priceId: UuidSchema,
  currency: CurrencySchema,
  quantity: BillingQuantitySchema.optional(),
  billingAnchorAt: TimestampSchema.optional(),
  metadata: SubscriptionMetadataSchema.optional(),
});
export type CreateSubscriptionBody = z.infer<typeof CreateSubscriptionBodySchema>;
export const UpdateSubscriptionBodySchema = z.strictObject({
  metadata: SubscriptionMetadataSchema,
});
export type UpdateSubscriptionBody = z.infer<typeof UpdateSubscriptionBodySchema>;
export const SetSubscriptionCancellationBodySchema = z.strictObject({
  cancelAtPeriodEnd: z.boolean(),
});
export type SetSubscriptionCancellationBody = z.infer<typeof SetSubscriptionCancellationBodySchema>;
export const ListSubscriptionsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  customerId: UuidSchema.optional(),
  priceId: UuidSchema.optional(),
  status: SubscriptionStatusSchema.optional(),
});
export type ListSubscriptionsQuery = z.infer<typeof ListSubscriptionsQuerySchema>;
export const ListSubscriptionInvoicesQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  status: InvoiceStatusSchema.optional(),
});
export type ListSubscriptionInvoicesQuery = z.infer<typeof ListSubscriptionInvoicesQuerySchema>;
