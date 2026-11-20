import { productsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createProductsHandlers } from "./handlers.js";
import type { ProductsService } from "./service.js";

export interface ProductsRoutesOptions {
  service: ProductsService;
}

export const productsRoutes: FastifyPluginAsyncZod<ProductsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createProductsHandlers(service);

  app.route({
    ...productsContract.create,
    handler: handlers.create,
  });

  app.route({
    ...productsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...productsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...productsContract.update,
    handler: handlers.update,
  });

  app.route({
    ...productsContract.changeStatus,
    handler: handlers.changeStatus,
  });
};
