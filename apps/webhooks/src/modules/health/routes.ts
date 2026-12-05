import type { FastifyPluginAsync } from "fastify";
import type { HealthService } from "./service.js";

export interface HealthRoutesOptions {
  service: HealthService;
}

export const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (app, { service }) => {
  app.get("/health", async () => ({ status: "ok" as const }));

  app.get("/health/ready", async (_request, reply) => {
    reply.header("cache-control", "no-store");

    if (await service.isReady()) return { status: "ok" as const };

    return reply.code(503).send({
      error: { code: "service_unavailable", message: "Service unavailable" },
    });
  });
};
