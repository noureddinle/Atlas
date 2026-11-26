import { potsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createPotsHandlers } from "./handlers.js";
import type { PotsService } from "./service.js";

export interface PotsRoutesOptions {
  service: PotsService;
}

export const potsRoutes: FastifyPluginAsyncZod<PotsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createPotsHandlers(service);

  app.route({ ...potsContract.create, handler: handlers.create });
  app.route({ ...potsContract.list, handler: handlers.list });
  app.route({ ...potsContract.get, handler: handlers.get });
  app.route({ ...potsContract.balance, handler: handlers.balance });
  app.route({ ...potsContract.update, handler: handlers.update });
  app.route({ ...potsContract.close, handler: handlers.close });

  app.route({
    ...potsContract.createTransfer,
    handler: handlers.createTransfer,
  });
  app.route({
    ...potsContract.listTransfers,
    handler: handlers.listTransfers,
  });
  app.route({
    ...potsContract.getTransfer,
    handler: handlers.getTransfer,
  });
  app.route({
    ...potsContract.cancelTransfer,
    handler: handlers.cancelTransfer,
  });
};