import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { checkoutContract } from "@software/contract";
import { createCheckoutHandlers } from "./handlers.js";
import type { CheckoutService } from "./service.js";

export interface CheckoutRoutesOptions {
  service: CheckoutService;
}

export const checkoutRoutes: FastifyPluginAsyncZod<CheckoutRoutesOptions> = async (
  app,
  { service },
) => {
  const shutdown = new AbortController();

  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Checkout streams are shutting down"));
  });

  const handlers = createCheckoutHandlers(service, shutdown.signal);

  app.route({ ...checkoutContract.createOrigin, handler: handlers.createOrigin });
  app.route({ ...checkoutContract.listOrigins, handler: handlers.listOrigins });
  app.route({ ...checkoutContract.getOrigin, handler: handlers.getOrigin });
  app.route({ ...checkoutContract.updateOrigin, handler: handlers.updateOrigin });
  app.route({ ...checkoutContract.create, handler: handlers.create });
  app.route({ ...checkoutContract.list, handler: handlers.list });
  app.route({ ...checkoutContract.get, handler: handlers.get });
  app.route({ ...checkoutContract.expire, handler: handlers.expire });
  app.route({
    ...checkoutContract.publicGet,
    logSerializers: { req: () => ({ method: "GET", url: checkoutContract.publicGet.url }) },
    handler: handlers.publicGet,
  });
  app.route({
    ...checkoutContract.publicStream,
    config: {
      ...checkoutContract.publicStream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "checkout:stream" },
    },
    logSerializers: {
      req: () => ({
        method: "GET",
        url: checkoutContract.publicStream.url,
      }),
    },
    handler: handlers.publicStream,
  });
  app.route({
    ...checkoutContract.pay,
    logSerializers: { req: () => ({ method: "POST", url: checkoutContract.pay.url }) },
    handler: handlers.pay,
  });
};
