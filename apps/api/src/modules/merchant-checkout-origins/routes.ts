import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { merchantCheckoutOriginsContract } from "@software/contract";
import { createMerchantCheckoutOriginsHandlers } from "./handlers.js";
import type { MerchantCheckoutOriginsService } from "./service.js";

export interface MerchantCheckoutOriginsRoutesOptions {
  service: MerchantCheckoutOriginsService;
}

export const merchantCheckoutOriginsRoutes: FastifyPluginAsyncZod<
  MerchantCheckoutOriginsRoutesOptions
> = async (app, { service }) => {
  const handlers = createMerchantCheckoutOriginsHandlers(service);

  app.route({
    ...merchantCheckoutOriginsContract.create,
    handler: handlers.create,
  });

  app.route({
    ...merchantCheckoutOriginsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...merchantCheckoutOriginsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...merchantCheckoutOriginsContract.update,
    handler: handlers.update,
  });
};