import { z } from "zod";
import { AccountParamsSchema, ListAccountsQuerySchema } from "../accounts/requests.js";

export const McpListAccountsInputSchema = ListAccountsQuerySchema.pick({
  cursor: true,
  kind: true,
}).extend({
  limit: z.int().min(1).max(50).default(20),
});

export type McpListAccountsInput = z.infer<typeof McpListAccountsInputSchema>;

export const McpGetAccountBalanceInputSchema = AccountParamsSchema.pick({
  accountId: true,
});

export type McpGetAccountBalanceInput = z.infer<typeof McpGetAccountBalanceInputSchema>;
