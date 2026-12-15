import { AppError } from "@atlas/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createAuthentication } from "./authentication.js";
import { createAuthorization } from "./authorization.js";
import { mcpChallenge } from "./mcp.js";
import type { RateLimitPolicy } from "./rate-limit.js";
import type { MiddlewareOptions } from "./types.js";

export function createAccessMiddleware(options: MiddlewareOptions) {
  const authenticate = createAuthentication(options);
  const authorize = createAuthorization(options.db);

  async function applyRateLimit(
    request: FastifyRequest,
    reply: FastifyReply,
    policy: RateLimitPolicy,
  ): Promise<void> {
    const subject = policy.subject ?? "ip";

    const limiter =
      subject === "merchant"
        ? options.merchantRateLimit
        : subject === "api_key"
          ? options.apiKeyRateLimit
          : options.rateLimit;

    if (!limiter) {
      throw new Error(`Rate limiter is not configured for ${subject}.`);
    }

    await limiter(request, reply, policy);
  }

  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    request.auth = null;

    if (request.is404) {
      return;
    }

    const policy = request.routeOptions.config.access;

    if (!policy) {
      throw new Error("Route access policy is missing.");
    }

    if (policy.kind !== "public" || request.routeOptions.config.cacheControl === "no-store") {
      reply.header("Cache-Control", "no-store");
    }

    if (policy.kind === "checkout_token") {
      reply.header("Referrer-Policy", "no-referrer");
    }

    const routeRateLimit = request.routeOptions.config.rateLimit;

    if (routeRateLimit && (routeRateLimit.subject ?? "ip") === "ip") {
      await applyRateLimit(request, reply, routeRateLimit);
    }

    try {
      const principal = await authenticate(request, policy);

      request.auth = await authorize(principal, policy, request.params);
    } catch (error) {
      if (
        error instanceof AppError &&
        error.code === "unauthorized" &&
        policy.kind !== "checkout_token"
      ) {
        reply.header(
          "WWW-Authenticate",
          policy.kind === "mcp_token" && options.mcp
            ? mcpChallenge(options.mcp, request.headers.authorization !== undefined)
            : "Bearer",
        );
      }

      throw error;
    }

    // A separate budget, so a looping AI client cannot block the merchant's own API requests.
    if (policy.kind === "mcp_token") {
      await applyRateLimit(request, reply, {
        bucket: "mcp",
        subject: "merchant",
      });
    }

    if (policy.kind === "merchant") {
      if (request.auth?.principal.kind === "api_key") {
        await applyRateLimit(request, reply, {
          bucket: "api",
          subject: "api_key",
        });
      }

      await applyRateLimit(request, reply, {
        bucket: "api",
        subject: "merchant",
      });
    }

    if (
      routeRateLimit &&
      (routeRateLimit.subject === "merchant" || routeRateLimit.subject === "api_key")
    ) {
      await applyRateLimit(request, reply, routeRateLimit);
    }
  };
}

export function registerMiddleware(app: FastifyInstance, options: MiddlewareOptions): void {
  app.decorateRequest("auth", null);
  app.addHook("preValidation", createAccessMiddleware(options));
}
