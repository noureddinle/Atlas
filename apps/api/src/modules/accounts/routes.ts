import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { accountsContract } from "@software/contract";
import { createAccountsHandlers } from "./handlers.js";
import type { AccountsService } from "./service.js";

export interface AccountsRoutesOptions {
  service: AccountsService;
}

export const accountsRoutes: FastifyPluginAsyncZod<AccountsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createAccountsHandlers(service);

  app.route({
    ...accountsContract.create,
    handler: handlers.create,
  });

  app.route({
    ...accountsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...accountsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...accountsContract.setDefault,
    handler: handlers.setDefault,
  });

  app.route({
    ...accountsContract.disable,
    handler: handlers.disable,
  });
};
