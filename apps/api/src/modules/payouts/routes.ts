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
  const handlers = createPayoutsHandlers(service);
  app.route({
    ...payoutsContract.quote,
    logSerializers: { req: () => ({ method: "GET", url: payoutsContract.quote.url }) },
    handler: handlers.quote,
  });
  app.route({ ...payoutsContract.request, handler: handlers.request });
  app.route({ ...payoutsContract.list, handler: handlers.list });
  app.route({ ...payoutsContract.get, handler: handlers.get });
  app.route({ ...payoutsContract.cancel, handler: handlers.cancel });
};
