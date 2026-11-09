import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { paymentLinksContract } from "@software/contract";
import { createPaymentLinksHandlers } from "./handlers.js";
import type { PaymentLinksService } from "./service.js";

export interface PaymentLinksRoutesOptions {
  service: PaymentLinksService;
}

export const paymentLinksRoutes:
  FastifyPluginAsyncZod<PaymentLinksRoutesOptions> = async (
    app,
    { service },
  ) => {
    const handlers = createPaymentLinksHandlers(service);

    app.route({
      ...paymentLinksContract.create,
      handler: handlers.create,
    });

    app.route({
      ...paymentLinksContract.list,
      handler: handlers.list,
    });

    app.route({
      ...paymentLinksContract.get,
      handler: handlers.get,
    });

    app.route({
      ...paymentLinksContract.update,
      handler: handlers.update,
    });

    app.route({
      ...paymentLinksContract.publicGet,
      handler: handlers.publicGet,
    });

    app.route({
      ...paymentLinksContract.openCheckout,
      handler: handlers.openCheckout,
    });
  };