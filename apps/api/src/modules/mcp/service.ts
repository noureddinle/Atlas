import { type McpMessage, McpReadScopeSchema, type McpResourceMetadata } from "@atlas/contract";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { FastifyBaseLogger } from "fastify";
import type { McpResource } from "../../http/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { createMcpServer } from "./server.js";
import { createMcpTools, type McpAccounts } from "./tools.js";

export interface McpServiceOptions {
  accounts: McpAccounts;
  resource: McpResource;
}

export interface McpRequest {
  context: AuthContext | null;
  headers: Headers;
  message: McpMessage;
  log: FastifyBaseLogger;
}

export function createMcpService({ accounts, resource }: McpServiceOptions) {
  const tools = createMcpTools(accounts);

  const metadata: McpResourceMetadata = {
    resource: resource.url,
    resource_name: "Atlas",
    authorization_servers: [resource.issuer],
    scopes_supported: McpReadScopeSchema.options,
    bearer_methods_supported: ["header"],
  };

  async function handle({ context, headers, message, log }: McpRequest): Promise<Response> {
    const handler = createMcpHandler(() => createMcpServer(tools, context, log), {
      maxSubscriptions: 0,
      logger: log,
      onerror: (error) => log.warn({ errorType: error.name }, "MCP message refused"),
    });

    return handler.fetch(new Request(resource.url, { method: "POST", headers }), {
      parsedBody: message,
    });
  }

  return { metadata, handle };
}

export type McpService = ReturnType<typeof createMcpService>;
