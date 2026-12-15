import { z } from "zod";
import { AccountSchema } from "../accounts/schemas.js";

export const McpReadToolSchema = z.enum(["list_accounts", "get_account_balance"]);
export type McpReadTool = z.infer<typeof McpReadToolSchema>;

export const McpReadScopeSchema = z.enum(["accounts:read"]);
export type McpReadScope = z.infer<typeof McpReadScopeSchema>;

const accountFields = {
  id: true,
  kind: true,
  name: true,
  status: true,
  currency: true,
} as const;

const [main, pot] = AccountSchema.options;

export const McpAccountSchema = z.discriminatedUnion("kind", [
  main.pick(accountFields),
  pot.pick(accountFields),
]);

export type McpAccount = z.infer<typeof McpAccountSchema>;
