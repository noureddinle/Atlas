import { recipientsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createRecipientsHandlers } from "./handlers.js";
import type { RecipientsService } from "./service.js";

export interface RecipientsRoutesOptions {
  service: RecipientsService;
}

export const recipientsRoutes: FastifyPluginAsyncZod<RecipientsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createRecipientsHandlers(service);

  app.route({ ...recipientsContract.create, handler: handlers.create });
  app.route({ ...recipientsContract.list, handler: handlers.list });
  app.route({ ...recipientsContract.get, handler: handlers.get });
  app.route({ ...recipientsContract.startConfirmation, handler: handlers.startConfirmation });
  app.route({ ...recipientsContract.confirm, handler: handlers.confirm });
  app.route({ ...recipientsContract.disable, handler: handlers.disable });
};
