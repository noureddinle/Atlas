import type { AccessPolicy } from "@software/contract";
import type { AuthContext, RateLimitPolicy } from "../middleware/index.js";
import "fastify";

declare module "fastify" {
  interface FastifyContextConfig {
    access?: AccessPolicy;
    rateLimit?: RateLimitPolicy;
    cacheControl?: "no-store";
  }

  interface FastifyRequest {
    auth: AuthContext | null;
  }
}
