import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { apiKeysContract } from "@software/contract";
import type { SessionAuthenticator } from "../auth/authentication.js";
import { createApiKeysHandlers } from "./handlers.js";
import type { ApiKeysService } from "./service.js";

export interface ApiKeysRoutesOptions {
  service: ApiKeysService;
  auth: SessionAuthenticator;
}

export const apiKeysRoutes: FastifyPluginAsyncZod<ApiKeysRoutesOptions> = async (
  app,
  { service, auth },
) => {
  const handlers = createApiKeysHandlers(service, auth);

  app.route({
    ...apiKeysContract.create,
    handler: handlers.create,
  });

  app.route({
    ...apiKeysContract.list,
    handler: handlers.list,
  });

  app.route({
    ...apiKeysContract.get,
    handler: handlers.get,
  });

  app.route({
    ...apiKeysContract.rename,
    handler: handlers.rename,
  });

  app.route({
    ...apiKeysContract.revoke,
    handler: handlers.revoke,
  });

  app.route({
    ...apiKeysContract.rotate,
    handler: handlers.rotate,
  });
};