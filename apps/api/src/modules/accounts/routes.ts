import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { bankAccountsContract } from "@software/contract";
import { createAccountsHandlers } from "./handlers.js";
import type { AccountsService } from "./service.js";

export interface AccountsRoutesOptions {
  service: AccountsService;
}

export const accountsRoutes:
  FastifyPluginAsyncZod<AccountsRoutesOptions> = async (
    app,
    { service },
  ) => {
    const handlers = createAccountsHandlers(service);

    app.route({
      ...bankAccountsContract.create,
      handler: handlers.create,
    });

    app.route({
      ...bankAccountsContract.list,
      handler: handlers.list,
    });

    app.route({
      ...bankAccountsContract.get,
      handler: handlers.get,
    });

    app.route({
      ...bankAccountsContract.setDefault,
      handler: handlers.setDefault,
    });

    app.route({
      ...bankAccountsContract.disable,
      handler: handlers.disable,
    });
  };