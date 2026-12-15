import { z } from "zod";
import { AccountBalanceSchema } from "../accounts/schemas.js";
import { UuidSchema } from "../common/identifiers.js";
import { McpAccountSchema } from "./schemas.js";

export const McpListAccountsOutputSchema = z.strictObject({
  items: z.array(McpAccountSchema).max(50),
  nextCursor: UuidSchema.nullable(),
});
export type McpListAccountsOutput = z.infer<typeof McpListAccountsOutputSchema>;

export const McpGetAccountBalanceOutputSchema = z.strictObject({
  account: McpAccountSchema,
  balance: AccountBalanceSchema,
});
export type McpGetAccountBalanceOutput = z.infer<typeof McpGetAccountBalanceOutputSchema>;
