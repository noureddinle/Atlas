import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { walletsContract } from "@software/contract";
import { createWalletsHandlers } from "./handlers.js";
import type { WalletsService } from "./service.js";

export interface WalletsRoutesOptions {
  service: WalletsService;
}

export const walletsRoutes:
  FastifyPluginAsyncZod<WalletsRoutesOptions> = async (
    app,
    { service },
  ) => {
    const handlers = createWalletsHandlers(service);

    app.route({
      ...walletsContract.list,
      handler: handlers.list,
    });

    app.route({
      ...walletsContract.get,
      handler: handlers.get,
    });

    app.route({
      ...walletsContract.balance,
      handler: handlers.balance,
    });

    app.route({
      ...walletsContract.limits,
      handler: handlers.limits,
    });
  };