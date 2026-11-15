import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { payoutsContract } from "@software/contract";
import { createPayoutsHandlers } from "./handlers.js";
import type { PayoutsService } from "./service.js";

export interface PayoutsRoutesOptions {
  service: PayoutsService;
}

export const payoutsRoutes: FastifyPluginAsyncZod<PayoutsRoutesOptions> = async (
  app,
  { service },
) => {
  const shutdown = new AbortController();
  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Payout streams are shutting down"));
  });
  const handlers = createPayoutsHandlers(service, shutdown.signal);
  app.route({
    ...payoutsContract.quote,
    logSerializers: { req: () => ({ method: "GET", url: payoutsContract.quote.url }) },
    handler: handlers.quote,
  });
  app.route({ ...payoutsContract.request, handler: handlers.request });
  app.route({ ...payoutsContract.list, handler: handlers.list });
  app.route({ ...payoutsContract.get, handler: handlers.get });
  app.route({ ...payoutsContract.cancel, handler: handlers.cancel });
  app.route({
    ...payoutsContract.stream,
    config: {
      ...payoutsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "payouts:stream" },
    },
    handler: handlers.stream,
  });
};
