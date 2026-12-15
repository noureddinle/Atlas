import { z } from "zod";
import { McpGetAccountBalanceInputSchema, McpListAccountsInputSchema } from "./requests.js";
import { McpGetAccountBalanceOutputSchema, McpListAccountsOutputSchema } from "./responses.js";
import type { McpReadTool } from "./schemas.js";

export const McpReadScopeSchema = z.enum(["accounts:read"]);
export type McpReadScope = z.infer<typeof McpReadScopeSchema>;

type McpReadToolDefinition = {
  description: string;
  requiredScope: McpReadScope;
  inputSchema: z.ZodObject;
  outputSchema: z.ZodObject;
};

export const mcpReadTools = {
  list_accounts: {
    description: "List the merchant's Main and pot accounts.",
    requiredScope: "accounts:read",
    inputSchema: McpListAccountsInputSchema,
    outputSchema: McpListAccountsOutputSchema,
  },
  get_account_balance: {
    description: "Get one account's available, pending and reserved balances in MAD centimes.",
    requiredScope: "accounts:read",
    inputSchema: McpGetAccountBalanceInputSchema,
    outputSchema: McpGetAccountBalanceOutputSchema,
  },
} as const satisfies Record<McpReadTool, McpReadToolDefinition>;
