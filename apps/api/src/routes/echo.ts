import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox";
import { echoContract } from "@software/contract/echo";
import { idempotencyPlugin } from "../plugins/idempotency.js";

export const echoRoutes: FastifyPluginAsyncTypebox = async (app) => {
  await idempotencyPlugin(app, {});
  app.route({ ...echoContract, handler: async (request) => ({ message: request.body.message }) });
};
