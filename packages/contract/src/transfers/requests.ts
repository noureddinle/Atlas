import { z } from "zod";
import { BillingPositiveMinorAmountSchema } from "../common/billing.js";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import { TransferStatusSchema } from "./schemas.js";
import { ChatActionRefSchema } from "../chat/schemas.js";

export const TransferParamsSchema = MerchantParamsSchema.extend({ transferId: UuidSchema });
export type TransferParams = z.infer<typeof TransferParamsSchema>;

export const CreateTransferBodySchema = z
  .strictObject({
    sourceAccountId: UuidSchema,
    destinationAccountId: UuidSchema,
    amountMinor: BillingPositiveMinorAmountSchema,
  })
  .refine(
    (value) => value.sourceAccountId.toLowerCase() !== value.destinationAccountId.toLowerCase(),
    "Source and destination accounts must differ",
  );
export type CreateTransferBody = z.infer<typeof CreateTransferBodySchema>;

export const CreateTransferRequestBodySchema = CreateTransferBodySchema.safeExtend({
  chatAction: ChatActionRefSchema.optional(),
});

export type CreateTransferRequestBody = z.infer<typeof CreateTransferRequestBodySchema>;

export const ListTransfersQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  status: TransferStatusSchema.optional(),
  /** Transfers where this account is the source or destination. */
  accountId: UuidSchema.optional(),
});
export type ListTransfersQuery = z.infer<typeof ListTransfersQuerySchema>;
