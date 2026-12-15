import { mcpContract } from "@atlas/contract";

/** The public URLs of the MCP server. Access tokens only work for this exact `url`. */
export interface McpResource {
  url: string;
  metadataUrl: string;
}

export function createMcpResource(apiOrigin: string): McpResource {
  return {
    url: new URL(mcpContract.transport.url, apiOrigin).href,
    metadataUrl: new URL(mcpContract.metadata.url, apiOrigin).href,
  };
}
