import type { ContractGroup } from "../common/http.js";
import { authenticatedErrorResponses } from "../common/responses.js";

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
      response: {
        401: authenticatedErrorResponses[401],
        403: authenticatedErrorResponses[403],
        429: authenticatedErrorResponses[429],
      },
    },
  },
} satisfies ContractGroup;
