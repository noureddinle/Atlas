import { mcpReadTools } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import { type CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { FastifyBaseLogger } from "fastify";
import type { AuthContext } from "../auth/identity/index.js";
import type { McpTools } from "./tools.js";

const annotations = { readOnlyHint: true, openWorldHint: false };

export function createMcpServer(
  tools: McpTools,
  context: AuthContext | null,
  log: FastifyBaseLogger,
): McpServer {
  const server = new McpServer(
    { name: "atlas", title: "Atlas", version: "1.0.0" },
    { capabilities: { tools: { listChanged: false } } },
  );

  async function run(tool: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
    try {
      const output = await tool();

      return {
        content: [{ type: "text", text: JSON.stringify(output) }],
        structuredContent: output,
      };
    } catch (error) {
      const expected = error instanceof AppError;
      if (!expected) {
        log.error(
          { errorType: error instanceof Error ? error.name : "unknown" },
          "MCP tool failed",
        );
      }

      const text = expected ? error.message : "The tool failed. Try again later.";
      return { isError: true, content: [{ type: "text", text }] };
    }
  }

  server.registerTool("list_accounts", { ...mcpReadTools.list_accounts, annotations }, (input) =>
    run(() => tools.listAccounts(context, input)),
  );

  server.registerTool(
    "get_account_balance",
    { ...mcpReadTools.get_account_balance, annotations },
    (input) => run(() => tools.getAccountBalance(context, input)),
  );

  return server;
}
