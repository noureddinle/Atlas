import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { accountVerificationsContract } from "@software/contract";
import { createVerificationsHandlers } from "./handlers.js";
import type { VerificationsService } from "./service.js";

export interface VerificationsRoutesOptions {
  service: VerificationsService;
}

export const verificationsRoutes: FastifyPluginAsyncZod<VerificationsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createVerificationsHandlers(service);

  app.route({
    ...accountVerificationsContract.start,
    handler: handlers.start,
  });

  app.route({
    ...accountVerificationsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...accountVerificationsContract.get,
    handler: handlers.get,
  });
};
