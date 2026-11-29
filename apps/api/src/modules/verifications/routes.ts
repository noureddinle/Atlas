import { recipientVerificationsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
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
    ...recipientVerificationsContract.start,
    handler: handlers.start,
  });

  app.route({
    ...recipientVerificationsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...recipientVerificationsContract.get,
    handler: handlers.get,
  });
};
