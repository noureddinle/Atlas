import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { bankVerificationsContract } from "@software/contract";
import { createVerificationsHandlers } from "./handlers.js";
import type { VerificationsService } from "./service.js";

export interface VerificationsRoutesOptions {
  service: VerificationsService;
}

export const verificationsRoutes:
  FastifyPluginAsyncZod<VerificationsRoutesOptions> = async (
    app,
    { service },
  ) => {
    const handlers = createVerificationsHandlers(service);

    app.route({
      ...bankVerificationsContract.start,
      handler: handlers.start,
    });

    app.route({
      ...bankVerificationsContract.list,
      handler: handlers.list,
    });

    app.route({
      ...bankVerificationsContract.get,
      handler: handlers.get,
    });
  };