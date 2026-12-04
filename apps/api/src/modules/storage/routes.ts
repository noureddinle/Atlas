import { storageContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createStorageHandlers } from "./handlers.js";
import type { StorageService } from "./service.js";

export interface StorageRoutesOptions {
  service: StorageService;
}

export const storageRoutes: FastifyPluginAsyncZod<StorageRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createStorageHandlers(service);

  app.route({
    ...storageContract.create,
    handler: handlers.create,
  });

  app.route({
    ...storageContract.list,
    handler: handlers.list,
  });

  app.route({
    ...storageContract.get,
    handler: handlers.get,
  });

  app.route({
    ...storageContract.complete,
    handler: handlers.complete,
  });

  app.route({
    ...storageContract.download,
    handler: handlers.download,
  });

  app.route({
    ...storageContract.delete,
    handler: handlers.remove,
  });
};
