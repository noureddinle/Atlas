import type { ContractGroup } from "../common/http.js";
import { authenticatedErrorResponses, requestErrorResponses } from "../common/responses.js";
import { McpMessageSchema } from "./requests.js";
import { McpMessageResponseSchema, McpResourceMetadataSchema } from "./responses.js";

export const mcpContract = {
  transport: {
    method: "POST",
    url: "/mcp",
    config: { access: { kind: "mcp_token" } },
    schema: {
      operationId: "mcpTransport",
      tags: ["mcp"],
      summary: "Handle MCP messages",
      security: [{ mcpBearer: [] }],
      body: McpMessageSchema,
      response: {
        200: McpMessageResponseSchema,
        401: authenticatedErrorResponses[401],
        403: authenticatedErrorResponses[403],
        429: authenticatedErrorResponses[429],
      },
    },
  },
  metadata: {
    method: "GET",
    url: "/.well-known/oauth-protected-resource/mcp",
    config: { access: { kind: "public" } },
    schema: {
      operationId: "mcpMetadata",
      tags: ["mcp"],
      summary: "Describe the MCP server and its authorization server",
      security: [],
      response: { ...requestErrorResponses, 200: McpResourceMetadataSchema },
    },
  },
} satisfies ContractGroup;
