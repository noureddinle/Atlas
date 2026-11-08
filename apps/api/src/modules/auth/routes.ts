import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { authContract } from "@software/contract";
import { createAuthHandlers } from "./handlers.js";
import type { AuthService } from "./service.js";

export interface AuthRoutesOptions {
  service: AuthService;
}

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createAuthHandlers(service);

  app.route({
    ...authContract.login,
    handler: handlers.login,
  });

  app.route({
    ...authContract.current,
    handler: handlers.current,
  });

  app.route({
    ...authContract.logout,
    handler: handlers.logout,
  });

  app.route({
    ...authContract.logoutAll,
    handler: handlers.logoutAll,
  });
};