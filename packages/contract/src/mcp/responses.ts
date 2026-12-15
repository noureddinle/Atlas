import { z } from "zod";
import { AccountBalanceSchema } from "../accounts/schemas.js";
import { UuidSchema } from "../common/identifiers.js";
import { McpAccountSchema, McpReadScopeSchema } from "./schemas.js";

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

export const McpResourceMetadataSchema = z.strictObject({
  resource: z.url(),
  resource_name: z.string(),
  authorization_servers: z.tuple([z.url()]),
  scopes_supported: z.array(McpReadScopeSchema),
  bearer_methods_supported: z.tuple([z.literal("header")]),
});
export type McpResourceMetadata = z.infer<typeof McpResourceMetadataSchema>;

/** The MCP server builds this, so the API does not check it again. */
export const McpMessageResponseSchema = z
  .unknown()
  .describe("A JSON-RPC response, sent as JSON or as an event stream.");
