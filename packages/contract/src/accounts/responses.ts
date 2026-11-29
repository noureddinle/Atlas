import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { AccountBalanceSchema, AccountSchema } from "./schemas.js";

export const AccountResponseSchema = z.strictObject({ account: AccountSchema });
export type AccountResponse = z.infer<typeof AccountResponseSchema>;

export const AccountListResponseSchema = pageSchema(AccountSchema);
export type AccountListResponse = z.infer<typeof AccountListResponseSchema>;

export const AccountBalanceResponseSchema = z.strictObject({
  account: AccountSchema,
  balance: AccountBalanceSchema,
});
export type AccountBalanceResponse = z.infer<typeof AccountBalanceResponseSchema>;
