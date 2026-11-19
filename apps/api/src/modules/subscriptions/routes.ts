import { subscriptionsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createSubscriptionsHandlers } from "./handlers.js";
import type { SubscriptionsService } from "./service.js";

export interface SubscriptionsRoutesOptions {
  service: SubscriptionsService;
}

export const subscriptionsRoutes: FastifyPluginAsyncZod<SubscriptionsRoutesOptions> = async (
  app,
  { service },
) => {
  const shutdown = new AbortController();

  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Subscription streams are shutting down"));
  });

  const handlers = createSubscriptionsHandlers(service, shutdown.signal);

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
    ...subscriptionsContract.stream,
    config: {
      ...subscriptionsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "subscriptions:stream" },
    },
    handler: handlers.stream,
  });

  app.route({
    ...subscriptionsContract.invoices,
    handler: handlers.invoices,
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
