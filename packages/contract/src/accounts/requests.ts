import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import { DisplayNameSchema } from "../common/text.js";

export const AccountParamsSchema = MerchantParamsSchema.extend({ accountId: UuidSchema });
export type AccountParams = z.infer<typeof AccountParamsSchema>;

export const CreateAccountBodySchema = z.strictObject({
  holderName: DisplayNameSchema,
  rib: z.string().regex(/^[0-9]{24}$/),
  bankName: z.string().min(1).max(200).optional(),
});
export type CreateAccountBody = z.infer<typeof CreateAccountBodySchema>;

export const ListAccountsQuerySchema = PaginationQuerySchema.extend({
  includeDisabled: z.enum(["true", "false"]).optional(),
});
export type ListAccountsQuery = z.infer<typeof ListAccountsQuerySchema>;
