import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { echoContract } from "@software/contract";

export const echoRoutes: FastifyPluginAsyncZod = async (app) => {
  app.route({
    ...echoContract,
    handler: async (request) => ({
      message: request.body.message,
    }),
  });
};