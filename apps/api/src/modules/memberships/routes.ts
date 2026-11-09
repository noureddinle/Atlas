import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { membershipsContract } from "@software/contract";
import { createMembershipsHandlers } from "./handlers.js";
import type { MembershipsService } from "./service.js";

export interface MembershipsRoutesOptions {
  service: MembershipsService;
}

export const membershipsRoutes: FastifyPluginAsyncZod<MembershipsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createMembershipsHandlers(service);

  app.route({
    ...membershipsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...membershipsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...membershipsContract.add,
    handler: handlers.add,
  });

  app.route({
    ...membershipsContract.changeRole,
    handler: handlers.changeRole,
  });

  app.route({
    ...membershipsContract.remove,
    handler: handlers.remove,
  });
};
