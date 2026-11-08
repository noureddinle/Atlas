import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { echoContract } from "@software/contract";
import { idempotencyPlugin } from "../plugins/idempotency.js";

export const echoRoutes: FastifyPluginAsyncZod = async (app) => {
  await idempotencyPlugin(app, {});
  app.route({ ...echoContract, handler: async (request) => ({ message: request.body.message }) });
};
