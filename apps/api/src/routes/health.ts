import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { healthContract } from "@software/contract/health";
import type { Database } from "@software/db/client";
import { type Kysely, sql } from "kysely";

export const healthRoutes: FastifyPluginAsyncZod<{ db: Kysely<Database> }> = async (
  app,
  { db },
) => {
  app.route({ ...healthContract.liveness, handler: async () => ({ status: "ok" as const }) });
  app.route({
    ...healthContract.database,
    handler: async (_request, reply) => {
      try {
        await sql`select 1`.execute(db);
        return { status: "ok" as const };
      } catch {
        return reply
          .code(503)
          .send({ error: { code: "database_unavailable", message: "Database unavailable" } });
      }
    },
  });
};
