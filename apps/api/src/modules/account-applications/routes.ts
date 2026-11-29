import { accountApplicationsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createAccountApplicationsHandlers } from "./handlers.js";
import type { AccountApplicationsService } from "./service.js";

export interface AccountApplicationsRoutesOptions {
  service: AccountApplicationsService;
}

export const accountApplicationsRoutes: FastifyPluginAsyncZod<
  AccountApplicationsRoutesOptions
> = async (app, { service }) => {
  const handlers = createAccountApplicationsHandlers(service);

  app.route({ ...accountApplicationsContract.create, handler: handlers.create });
  app.route({ ...accountApplicationsContract.list, handler: handlers.list });
  app.route({ ...accountApplicationsContract.get, handler: handlers.get });
  app.route({ ...accountApplicationsContract.update, handler: handlers.update });
  app.route({ ...accountApplicationsContract.submit, handler: handlers.submit });
};
