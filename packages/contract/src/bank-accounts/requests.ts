import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantParamsSchema } from "../common/params.js";
import { DisplayNameSchema } from "../common/text.js";

export const BankAccountParamsSchema = MerchantParamsSchema.extend({ bankAccountId: UuidSchema });
export type BankAccountParams = z.infer<typeof BankAccountParamsSchema>;

export const CreateBankAccountBodySchema = z.strictObject({
  holderName: DisplayNameSchema,
  rib: z.string().regex(/^[0-9]{24}$/),
  bankName: z.string().min(1).max(200).optional(),
});
export type CreateBankAccountBody = z.infer<typeof CreateBankAccountBodySchema>;

export const ListBankAccountsQuerySchema = PaginationQuerySchema.extend({
  includeDisabled: z.enum(["true", "false"]).optional(),
});
export type ListBankAccountsQuery = z.infer<typeof ListBankAccountsQuerySchema>;
