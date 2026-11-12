import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { subscriptionsContract } from "@software/contract";
import { createSubscriptionsHandlers } from "./handlers.js";
import type { SubscriptionsService } from "./service.js";

export interface SubscriptionsRoutesOptions {
  service: SubscriptionsService;
}

export const subscriptionsRoutes: FastifyPluginAsyncZod<
  SubscriptionsRoutesOptions
> = async (app, { service }) => {
  const handlers = createSubscriptionsHandlers(service);

  app.route({
    ...subscriptionsContract.create,
    handler: handlers.create,
  });

  app.route({
    ...subscriptionsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...subscriptionsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...subscriptionsContract.update,
    handler: handlers.update,
  });

  app.route({
    ...subscriptionsContract.cancel,
    handler: handlers.cancel,
  });

  app.route({
    ...subscriptionsContract.setCancellation,
    handler: handlers.setCancellation,
  });
};