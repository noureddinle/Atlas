import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { checkoutOriginsContract } from "@software/contract";
import { createCheckoutOriginsHandlers } from "./handlers.js";
import type { CheckoutOriginsService } from "./service.js";

export interface CheckoutOriginsRoutesOptions {
  service: CheckoutOriginsService;
}

export const checkoutOriginsRoutes: FastifyPluginAsyncZod<CheckoutOriginsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createCheckoutOriginsHandlers(service);

  app.route({
    ...checkoutOriginsContract.create,
    handler: handlers.create,
  });

  app.route({
    ...checkoutOriginsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...checkoutOriginsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...checkoutOriginsContract.update,
    handler: handlers.update,
  });
};
