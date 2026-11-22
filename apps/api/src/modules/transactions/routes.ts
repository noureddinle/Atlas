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
  const shutdown = new AbortController();

  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Transaction streams are shutting down"));
  });

  const handlers = createTransactionsHandlers(
    service,
    shutdown.signal,
  );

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

  app.route({
    ...transactionsContract.stream,
    config: {
      ...transactionsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "transactions:stream" },
    },
    handler: handlers.stream,
  });
};