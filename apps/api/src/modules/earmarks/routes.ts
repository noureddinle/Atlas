import { earmarksContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createEarmarksHandlers } from "./handlers.js";
import type { EarmarksService } from "./service.js";

export interface EarmarksRoutesOptions {
  service: EarmarksService;
}

export const earmarksRoutes: FastifyPluginAsyncZod<EarmarksRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createEarmarksHandlers(service);

  app.route({ ...earmarksContract.create, handler: handlers.create });
  app.route({ ...earmarksContract.list, handler: handlers.list });
  app.route({ ...earmarksContract.get, handler: handlers.get });
  app.route({ ...earmarksContract.update, handler: handlers.update });
  app.route({ ...earmarksContract.archive, handler: handlers.archive });
  app.route({
    ...earmarksContract.convertToPot,
    handler: handlers.convertToPot,
  });
};
