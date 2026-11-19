import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { customersContract } from "@atlas/contract";
import { createCustomersHandlers } from "./handlers.js";
import type { CustomersService } from "./service.js";

export interface CustomersRoutesOptions {
  service: CustomersService;
}

export const customersRoutes: FastifyPluginAsyncZod<CustomersRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createCustomersHandlers(service);

  app.route({
    ...customersContract.create,
    handler: handlers.create,
  });

  app.route({
    ...customersContract.list,
    handler: handlers.list,
  });

  app.route({
    ...customersContract.get,
    handler: handlers.get,
  });

  app.route({
    ...customersContract.update,
    handler: handlers.update,
  });

  app.route({
    ...customersContract.anonymize,
    handler: handlers.anonymize,
  });

  app.route({
    ...customersContract.payments,
    handler: handlers.payments,
  });
};
