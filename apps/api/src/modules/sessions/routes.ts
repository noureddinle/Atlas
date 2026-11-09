import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { sessionsContract } from "@software/contract";
import { createSessionsHandlers } from "./handlers.js";
import type { SessionsService } from "./service.js";

export interface SessionsRoutesOptions {
  service: SessionsService;
}

export const sessionsRoutes: FastifyPluginAsyncZod<SessionsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createSessionsHandlers(service);

  app.route({
    ...sessionsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...sessionsContract.revoke,
    handler: handlers.revoke,
  });
};
