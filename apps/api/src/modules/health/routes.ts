import { healthContract } from "@atlas/contract";
import type { Database } from "@atlas/db";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { type Kysely, sql } from "kysely";
import type { HealthService } from "./service.js";

export interface HealthRoutesOptions {
  db: Kysely<Database>;
  service: HealthService;
}

export const healthRoutes: FastifyPluginAsyncZod<HealthRoutesOptions> = async (
  app,
  { db, service },
) => {
  app.route({
    ...healthContract.liveness,
    config: { access: { kind: "public" } },
    handler: async () => ({ status: "ok" as const }),
  });

  app.route({
    ...healthContract.database,
    config: { access: { kind: "public" } },
    handler: async (_request, reply) => {
      try {
        await sql`select 1`.execute(db);
        return { status: "ok" as const };
      } catch {
        return reply.code(503).send({
          error: {
            code: "database_unavailable",
            message: "Database unavailable",
          },
        });
      }
    },
  });

  app.route({
    ...healthContract.readiness,
    config: {
      access: { kind: "public" },
      cacheControl: "no-store",
    },
    handler: async (_request, reply) => {
      if (await service.isReady()) {
        return { status: "ok" as const };
      }

      return reply.code(503).send({
        error: {
          code: "service_unavailable",
          message: "Service unavailable",
        },
      });
    },
  });
};
