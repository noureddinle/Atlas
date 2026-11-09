import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { apiKeysContract } from "@software/contract";
import { createApiKeysHandlers } from "./handlers.js";
import type { ApiKeysService } from "./service.js";

export interface ApiKeysRoutesOptions {
  service: ApiKeysService;
}

export const apiKeysRoutes: FastifyPluginAsyncZod<ApiKeysRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createApiKeysHandlers(service);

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
