import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { pricesContract } from "@atlas/contract";
import { createPricesHandlers } from "./handler.js";
import type { PricesService } from "./service.js";

export interface PricesRoutesOptions {
  service: PricesService;
}

export const pricesRoutes: FastifyPluginAsyncZod<PricesRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createPricesHandlers(service);

  app.route({
    ...pricesContract.create,
    handler: handlers.create,
  });

  app.route({
    ...pricesContract.list,
    handler: handlers.list,
  });

  app.route({
    ...pricesContract.get,
    handler: handlers.get,
  });

  app.route({
    ...pricesContract.update,
    handler: handlers.update,
  });

  app.route({
    ...pricesContract.changeStatus,
    handler: handlers.changeStatus,
  });
};
