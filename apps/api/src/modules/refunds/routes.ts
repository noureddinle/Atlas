import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { refundsContract } from "@software/contract";
import { createRefundsHandlers } from "./handlers.js";
import type { RefundsService } from "./service.js";

export interface RefundsRoutesOptions {
  service: RefundsService;
}

export const refundsRoutes: FastifyPluginAsyncZod<RefundsRoutesOptions> = async (
  app,
  { service },
) => {
  const shutdown = new AbortController();
  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Refund streams are shutting down"));
  });
  const handlers = createRefundsHandlers(service, shutdown.signal);
  app.route({ ...refundsContract.request, handler: handlers.request });
  app.route({ ...refundsContract.list, handler: handlers.list });
  app.route({ ...refundsContract.get, handler: handlers.get });
  app.route({ ...refundsContract.cancel, handler: handlers.cancel });
  app.route({
    ...refundsContract.stream,
    config: {
      ...refundsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "refunds:stream" },
    },
    handler: handlers.stream,
  });
};
