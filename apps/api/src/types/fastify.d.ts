import type { AccessPolicy } from "@software/contract";
import type { RateLimitPolicy } from "../middleware/rate-limit.js";
import type { AuthContext } from "../middleware/types.js";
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
