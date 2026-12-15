import { mcpContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import type { FastifyRequest } from "fastify";
import type { McpService } from "./service.js";

export interface McpRoutesOptions {
  service: McpService;
}

function toWebHeaders(headers: FastifyRequest["headers"]): Headers {
  const result = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === "string") result.set(name, value);
  }
  return result;
}

export const mcpRoutes: FastifyPluginAsyncZod<McpRoutesOptions> = async (app, { service }) => {
  app.route({
    ...mcpContract.metadata,
    handler: async () => service.metadata,
  });

  app.route({
    ...mcpContract.transport,
    handler: async (request, reply) => {
      // MCP requires an Origin check. Only browsers send one, and no web page is a client here.
      if (request.headers.origin !== undefined) {
        throw new AppError("forbidden", "MCP requests from web pages are not supported.");
      }

      const response = await service.handle({
        context: request.auth,
        headers: toWebHeaders(request.headers),
        message: request.body,
        log: request.log,
      });

      response.headers.set("Cache-Control", "no-store");
      return reply.send(response);
    },
  });

  // Clients on older MCP versions also try these, and expect a 405.
  app.route({
    method: ["GET", "DELETE"],
    url: mcpContract.transport.url,
    config: { access: { kind: "public" } },
    schema: { hide: true },
    handler: async (_request, reply) => reply.code(405).header("Allow", "POST").send(),
  });
};
