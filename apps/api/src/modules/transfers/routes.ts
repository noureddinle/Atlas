import { transfersContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createTransfersHandlers } from "./handlers.js";
import type { TransfersService } from "./service.js";

export interface TransfersRoutesOptions {
  service: TransfersService;
}

export const transfersRoutes: FastifyPluginAsyncZod<TransfersRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createTransfersHandlers(service);

  app.route({ ...transfersContract.create, handler: handlers.create });
  app.route({ ...transfersContract.list, handler: handlers.list });
  app.route({ ...transfersContract.get, handler: handlers.get });
  app.route({ ...transfersContract.cancel, handler: handlers.cancel });
};
