import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { authContract, type HttpContract } from "@software/contract";
import type { SessionCookies } from "../../http/index.js";
import type { RateLimitPolicy } from "../../middleware/index.js";
import { createAuthHandlers } from "./handlers.js";
import type { AuthService } from "./service.js";

export interface AuthRoutesOptions {
  service: AuthService;
  sessionCookies?: SessionCookies;
}

function authRoute<T extends HttpContract>(route: T, rateLimit?: RateLimitPolicy) {
  return {
    ...route,
    config: {
      ...route.config,
      cacheControl: "no-store" as const,
      ...(rateLimit === undefined ? {} : { rateLimit }),
    },
  };
}

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (
  app,
  { service, sessionCookies },
) => {
  const handlers = createAuthHandlers(service, sessionCookies);
  app.route({
    ...authRoute(authContract.browserLogin, { bucket: "auth:login", email: true }),
    handler: handlers.browserLogin,
  });
  app.route({
    ...authRoute(authContract.browserSession, { bucket: "auth:browserSession" }),
    handler: handlers.browserSession,
  });
  app.route({
    ...authRoute(authContract.register, { bucket: "auth:register", email: true }),
    handler: handlers.register,
  });
  app.route({
    ...authRoute(authContract.login, { bucket: "auth:login", email: true }),
    handler: handlers.login,
  });
  app.route({ ...authRoute(authContract.current), handler: handlers.current });
  app.route({ ...authRoute(authContract.logout), handler: handlers.logout });
  app.route({ ...authRoute(authContract.logoutAll), handler: handlers.logoutAll });
  app.route({
    ...authRoute(authContract.requestPasswordReset, {
      bucket: "auth:requestPasswordReset",
      email: true,
    }),
    handler: handlers.requestPasswordReset,
  });
  app.route({
    ...authRoute(authContract.resetPassword, { bucket: "auth:resetPassword" }),
    handler: handlers.resetPassword,
  });
  app.route({
    ...authRoute(authContract.changePassword, { bucket: "auth:changePassword" }),
    handler: handlers.changePassword,
  });
  app.route({
    ...authRoute(authContract.requestEmailVerification, {
      bucket: "auth:requestEmailVerification",
    }),
    handler: handlers.requestEmailVerification,
  });
  app.route({
    ...authRoute(authContract.verifyEmail, { bucket: "auth:verifyEmail" }),
    handler: handlers.verifyEmail,
  });
};
