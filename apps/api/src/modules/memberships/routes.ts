import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { membershipsContract } from "@software/contract";
import type {
  SessionAuthenticator,
} from "../auth/authentication.js";
import { createMembershipsHandlers } from "./handlers.js";
import type { MembershipsService } from "./service.js";

export interface MembershipsRoutesOptions {
  service: MembershipsService;
  auth: SessionAuthenticator;
}

export const membershipsRoutes:
  FastifyPluginAsyncZod<MembershipsRoutesOptions> = async (
    app,
    { service, auth },
  ) => {
    const handlers = createMembershipsHandlers(service, auth);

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