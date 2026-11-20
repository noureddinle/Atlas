import { taxRatesContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createTaxRatesHandlers } from "./handler.js";
import type { TaxRatesService } from "./service.js";

export interface TaxRatesRoutesOptions {
  service: TaxRatesService;
}

export const taxRatesRoutes: FastifyPluginAsyncZod<TaxRatesRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createTaxRatesHandlers(service);

  app.route({
    ...taxRatesContract.create,
    handler: handlers.create,
  });

  app.route({
    ...taxRatesContract.list,
    handler: handlers.list,
  });

  app.route({
    ...taxRatesContract.get,
    handler: handlers.get,
  });

  app.route({
    ...taxRatesContract.update,
    handler: handlers.update,
  });
};
