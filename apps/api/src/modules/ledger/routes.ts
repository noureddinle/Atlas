import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { ledgerContract } from "@software/contract";
import { createLedgerHandlers } from "./handlers.js";
import type { LedgerService } from "./service.js";

export interface LedgerRoutesOptions {
  service: LedgerService;
}

export const ledgerRoutes:
  FastifyPluginAsyncZod<LedgerRoutesOptions> = async (
    app,
    { service },
  ) => {
    const handlers = createLedgerHandlers(service);

    app.route({
      ...ledgerContract.list,
      handler: handlers.list,
    });

    app.route({
      ...ledgerContract.get,
      handler: handlers.get,
    });

    app.route({
      ...ledgerContract.walletEntries,
      handler: handlers.walletEntries,
    });
  };