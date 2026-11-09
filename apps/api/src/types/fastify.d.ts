import type { AccessPolicy } from "@software/contract";
import type { AuthContext } from "../middleware/types.js";
import "fastify";

declare module "fastify" {
  interface FastifyContextConfig {
    access?: AccessPolicy;
  }

  interface FastifyRequest {
    auth: AuthContext | null;
  }
}