import { echoContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";

export const echoRoutes: FastifyPluginAsyncZod = async (app) => {
  app.route({
    ...echoContract,
    config: { access: { kind: "public" } },
    handler: async (request) => ({
      message: request.body.message,
    }),
  });
};
