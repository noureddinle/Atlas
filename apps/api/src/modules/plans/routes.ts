import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { plansContract } from "@software/contract";
import { createPlansHandlers } from "./handlers.js";
import type { PlansService } from "./service.js";

export interface PlansRoutesOptions {
  service: PlansService;
}

export const plansRoutes: FastifyPluginAsyncZod<
  PlansRoutesOptions
> = async (app, { service }) => {
  const handlers = createPlansHandlers(service);

  app.route({
    ...plansContract.create,
    handler: handlers.create,
  });

  app.route({
    ...plansContract.list,
    handler: handlers.list,
  });

  app.route({
    ...plansContract.get,
    handler: handlers.get,
  });

  app.route({
    ...plansContract.update,
    handler: handlers.update,
  });

  app.route({
    ...plansContract.changeStatus,
    handler: handlers.changeStatus,
  });
};