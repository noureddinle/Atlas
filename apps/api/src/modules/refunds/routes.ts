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
  const handlers = createRefundsHandlers(service);
  app.route({ ...refundsContract.request, handler: handlers.request });
  app.route({ ...refundsContract.list, handler: handlers.list });
  app.route({ ...refundsContract.get, handler: handlers.get });
  app.route({ ...refundsContract.cancel, handler: handlers.cancel });
};
