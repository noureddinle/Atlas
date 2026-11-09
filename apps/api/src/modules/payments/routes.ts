import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { paymentsContract } from "@software/contract";
import { createPaymentsHandlers } from "./handlers.js";
import type { PaymentsService } from "./service.js";

export interface PaymentsRoutesOptions {
  service: PaymentsService;
}

export const paymentsRoutes:
  FastifyPluginAsyncZod<PaymentsRoutesOptions> = async (
    app,
    { service },
  ) => {
    const handlers = createPaymentsHandlers(service);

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
  };