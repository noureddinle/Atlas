import { AppError } from "@software/shared";
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
} from "fastify";
import { createAuthentication } from "./authentication.js";
import { createAuthorization } from "./authorization.js";
import type { MiddlewareOptions } from "./types.js";

export function createAccessMiddleware(
  options: MiddlewareOptions,
) {
  const authenticate = createAuthentication(options);
  const authorize = createAuthorization(options.db);

  return async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    request.auth = null;

    if (request.is404) {
      return;
    }

    const policy = request.routeOptions.config.access;

    if (!policy) {
      throw new Error("Route access policy is missing.");
    }

    if (policy.kind !== "public") {
      reply.header("Cache-Control", "no-store");
    }

    try {
      const principal = await authenticate(request, policy);

      request.auth = await authorize(
        principal,
        policy,
        request.params,
      );
    } catch (error) {
      if (
        error instanceof AppError &&
        error.code === "unauthorized" &&
        policy.kind !== "checkout_token"
      ) {
        reply.header("WWW-Authenticate", "Bearer");
      }

      throw error;
    }
  };
}

export function registerMiddleware(
  app: FastifyInstance,
  options: MiddlewareOptions,
): void {
  app.decorateRequest("auth", null);
  app.addHook("preHandler", createAccessMiddleware(options));
}