import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { paymentsContract } from "@software/contract";
import { createPaymentsHandlers } from "./handlers.js";
import type { PaymentsService } from "./service.js";

export interface PaymentsRoutesOptions {
  service: PaymentsService;
}

export const paymentsRoutes: FastifyPluginAsyncZod<PaymentsRoutesOptions> = async (
  app,
  { service },
) => {
  const shutdown = new AbortController();

  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Payment streams are shutting down"));
  });

  const handlers = createPaymentsHandlers(service, shutdown.signal);

  app.route({
    ...paymentsContract.create,
    handler: handlers.create,
  });

  app.route({
    ...paymentsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...paymentsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...paymentsContract.events,
    handler: handlers.events,
  });

  app.route({
    ...paymentsContract.stream,
    config: {
      ...paymentsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "payments:stream" },
    },
    handler: handlers.stream,
  });
};
