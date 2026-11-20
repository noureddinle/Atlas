import { merchantsContract } from "@atlas/contract";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { createMerchantsHandlers } from "./handlers.js";
import type { MerchantsService } from "./service.js";

export interface MerchantsRoutesOptions {
  service: MerchantsService;
}

export const merchantsRoutes: FastifyPluginAsyncZod<MerchantsRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createMerchantsHandlers(service);

  app.route({
    ...merchantsContract.create,
    handler: handlers.create,
  });

  app.route({
    ...merchantsContract.list,
    handler: handlers.list,
  });

  app.route({
    ...merchantsContract.get,
    handler: handlers.get,
  });

  app.route({
    ...merchantsContract.updateProfile,
    handler: handlers.updateProfile,
  });

  app.route({
    ...merchantsContract.updateDraft,
    handler: handlers.updateDraft,
  });

  app.route({
    ...merchantsContract.getTaxSettings,
    handler: handlers.getTaxSettings,
  });

  app.route({
    ...merchantsContract.getOnboarding,
    config: {
      ...merchantsContract.getOnboarding.config,
      cacheControl: "no-store",
    },
    handler: handlers.getOnboarding,
  });

  app.route({
    ...merchantsContract.updateTaxSettings,
    handler: handlers.updateTaxSettings,
  });
};
