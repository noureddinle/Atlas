import { accountsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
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

  app.route({ ...accountsContract.list, handler: handlers.list });
  app.route({ ...accountsContract.get, handler: handlers.get });
  app.route({ ...accountsContract.balance, handler: handlers.balance });
  app.route({ ...accountsContract.createPot, handler: handlers.createPot });
  app.route({ ...accountsContract.updatePot, handler: handlers.updatePot });
  app.route({ ...accountsContract.closePot, handler: handlers.closePot });
};
