import type {
  FastifyPluginAsyncZod,
} from "@fastify/type-provider-zod";
import { merchantsContract } from "@software/contract";
import type {
  SessionAuthenticator,
} from "../auth/authentication.js";
import { createMerchantsHandlers } from "./handlers.js";
import type { MerchantsService } from "./service.js";

export interface MerchantsRoutesOptions {
  service: MerchantsService;
  auth: SessionAuthenticator;
}

export const merchantsRoutes:
  FastifyPluginAsyncZod<MerchantsRoutesOptions> = async (
    app,
    { service, auth },
  ) => {
    const handlers = createMerchantsHandlers(service, auth);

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
  };