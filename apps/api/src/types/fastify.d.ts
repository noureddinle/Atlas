import type { AccessPolicy } from "@software/contract";
import "fastify";

declare module "fastify" {
  interface FastifyContextConfig {
    access?: AccessPolicy;
  }
}