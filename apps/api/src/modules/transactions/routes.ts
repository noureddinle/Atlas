import { transactionsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createTransactionsHandlers } from "./handlers.js";
import type { TransactionsService } from "./service.js";

export interface TransactionsRoutesOptions {
  service: TransactionsService;
}

export const transactionsRoutes: FastifyPluginAsyncZod<
  TransactionsRoutesOptions
> = async (app, { service }) => {
  const handlers = createTransactionsHandlers(service);

  app.route({
    ...transactionsContract.list,
    config: {
      ...transactionsContract.list.config,
      cacheControl: "no-store",
    },
    handler: handlers.list,
  });

  app.route({
    ...transactionsContract.get,
    config: {
      ...transactionsContract.get.config,
      cacheControl: "no-store",
    },
    handler: handlers.get,
  });
};