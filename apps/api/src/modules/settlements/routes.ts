import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { settlementsContract } from "@software/contract";
import { createSettlementsHandlers } from "./handlers.js";
import type { SettlementsService } from "./service.js";

export interface SettlementsRoutesOptions {
  service: SettlementsService;
}

export const settlementsRoutes: FastifyPluginAsyncZod<SettlementsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createSettlementsHandlers(service);
  app.route({ ...settlementsContract.list, handler: handlers.list });
  app.route({ ...settlementsContract.get, handler: handlers.get });
  app.route({ ...settlementsContract.lines, handler: handlers.lines });
};
