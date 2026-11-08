import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { sessionsContract } from "@software/contract";
import type {
  SessionAuthenticator,
} from "../auth/authentication.js";
import { createSessionsHandlers } from "./handlers.js";
import type { SessionsService } from "./service.js";

export interface SessionsRoutesOptions {
  service: SessionsService;
  auth: SessionAuthenticator;
}

export const sessionsRoutes:
  FastifyPluginAsyncZod<SessionsRoutesOptions> = async (
    app,
    { service, auth },
  ) => {
    const handlers = createSessionsHandlers(service, auth);

    app.route({
      ...sessionsContract.list,
      handler: handlers.list,
    });

    app.route({
      ...sessionsContract.revoke,
      handler: handlers.revoke,
    });
  };