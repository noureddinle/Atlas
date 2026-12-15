import { type HttpContract, oauthContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { RateLimitMiddleware } from "../../middleware/index.js";
import { requireSessionPrincipal } from "../auth/identity/index.js";
import { oauthErrorHandler } from "./errors.js";
import { registerFormBodyParser } from "./parameters.js";
import type { OauthService } from "./service.js";

export interface OauthRoutesOptions {
  service: OauthService;

  /** Allows for many users behind one address, as hosted MCP clients have. */
  rateLimit: RateLimitMiddleware;
}

/** Called by MCP clients, which send forms and expect OAuth errors. */
const clientRoutes: FastifyPluginAsyncZod<OauthRoutesOptions> = async (
  app,
  { service, rateLimit },
) => {
  registerFormBodyParser(app);
  app.setErrorHandler(oauthErrorHandler);

  function clientRoute<T extends HttpContract>(route: T, bucket: string) {
    return {
      ...route,
      config: { ...route.config, cacheControl: "no-store" as const },
      onRequest: (request: FastifyRequest, reply: FastifyReply) =>
        rateLimit(request, reply, { bucket }),
    };
  }

  app.route({
    ...clientRoute(oauthContract.token, "oauth:token"),
    handler: (request) => service.exchange(request.body),
  });

  app.route({
    ...clientRoute(oauthContract.revoke, "oauth:revoke"),
    handler: async (request) => {
      await service.revoke(request.body);
      return {};
    },
  });
};

export const oauthRoutes: FastifyPluginAsyncZod<OauthRoutesOptions> = async (app, options) => {
  const { service } = options;

  app.route({
    ...oauthContract.metadata,
    handler: async () => service.metadata,
  });

  app.route({
    ...oauthContract.authorization,
    handler: (request) => service.inspect(request.query),
  });

  app.route({
    ...oauthContract.decide,
    config: { ...oauthContract.decide.config, rateLimit: { bucket: "oauth:decide" } },
    handler: (request) =>
      service.decide(requireSessionPrincipal(request.auth).user.id, request.body),
  });

  await app.register(clientRoutes, options);
};
