import { moneyRulesContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createMoneyRulesHandlers } from "./handlers.js";
import type { MoneyRulesService } from "./service.js";

export interface MoneyRulesRoutesOptions {
  service: MoneyRulesService;
}

export const moneyRulesRoutes: FastifyPluginAsyncZod<MoneyRulesRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createMoneyRulesHandlers(service);

  app.route({ ...moneyRulesContract.list, handler: handlers.list });
  app.route({ ...moneyRulesContract.get, handler: handlers.get });
  app.route({ ...moneyRulesContract.disable, handler: handlers.disable });
};
