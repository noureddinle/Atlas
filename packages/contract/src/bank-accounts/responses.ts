import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { BankAccountSchema } from "./schemas.js";

export const BankAccountResponseSchema = z.strictObject({ bankAccount: BankAccountSchema });
export type BankAccountResponse = z.infer<typeof BankAccountResponseSchema>;

export const BankAccountListResponseSchema = pageSchema(BankAccountSchema);
export type BankAccountListResponse = z.infer<typeof BankAccountListResponseSchema>;
