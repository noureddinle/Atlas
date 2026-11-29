import { z } from "zod";
import { BillingPositiveMinorAmountSchema } from "../common/billing.js";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import { AccountKindSchema } from "./lifecycle.js";
import { AccountNameSchema } from "./schemas.js";

export const AccountParamsSchema = MerchantParamsSchema.extend({ accountId: UuidSchema });
export type AccountParams = z.infer<typeof AccountParamsSchema>;

export const ListAccountsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  kind: AccountKindSchema.optional(),
});
export type ListAccountsQuery = z.infer<typeof ListAccountsQuerySchema>;

export const CreatePotAccountBodySchema = z.strictObject({
  mainAccountId: UuidSchema,
  name: AccountNameSchema,
  targetAmountMinor: BillingPositiveMinorAmountSchema.nullable().optional(),
});
export type CreatePotAccountBody = z.infer<typeof CreatePotAccountBodySchema>;

export const UpdatePotAccountBodySchema = z
  .strictObject({
    name: AccountNameSchema.optional(),
    targetAmountMinor: BillingPositiveMinorAmountSchema.nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one pot account field",
  );
export type UpdatePotAccountBody = z.infer<typeof UpdatePotAccountBodySchema>;
