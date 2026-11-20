import type { AccessPolicy } from "@atlas/contract";
import type { SseAdmission } from "../http/sse/index.js";
import type { RateLimitPolicy } from "../middleware/index.js";
import type { AuthContext } from "../modules/auth/identity/index.js";
import "fastify";

declare module "fastify" {
  interface FastifyInstance {
    sse?: SseAdmission;
  }

  interface FastifyContextConfig {
    access?: AccessPolicy;
    rateLimit?: RateLimitPolicy;
    cacheControl?: "no-store";
  }

  interface FastifyRequest {
    auth: AuthContext | null;
  }
}
