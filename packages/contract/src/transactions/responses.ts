import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { TransactionSchema } from "./schemas.js";

export const TransactionResponseSchema = z.strictObject({
  transaction: TransactionSchema,
});
export type TransactionResponse = z.infer<
  typeof TransactionResponseSchema
>;

export const TransactionListResponseSchema = pageSchema(TransactionSchema);
export type TransactionListResponse = z.infer<
  typeof TransactionListResponseSchema
>;