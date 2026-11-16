import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { invoicesContract } from "@software/contract";
import { createInvoicesHandlers } from "./handlers.js";
import type { InvoicesService } from "./service.js";

export interface InvoicesRoutesOptions {
  service: InvoicesService;
}

export const invoicesRoutes: FastifyPluginAsyncZod<InvoicesRoutesOptions> = async (
  app,
  { service },
) => {
  const shutdown = new AbortController();

  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Invoice streams are shutting down"));
  });

  const handlers = createInvoicesHandlers(service, shutdown.signal);

  app.route({
    ...invoicesContract.create,
    handler: handlers.create,
  });

  app.route({
    ...invoicesContract.list,
    handler: handlers.list,
  });

  app.route({
    ...invoicesContract.get,
    handler: handlers.get,
  });

  app.route({
    ...invoicesContract.stream,
    config: {
      ...invoicesContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "invoices:stream" },
    },
    handler: handlers.stream,
  });

  app.route({
    ...invoicesContract.update,
    handler: handlers.update,
  });

  app.route({
    ...invoicesContract.updateMetadata,
    handler: handlers.updateMetadata,
  });

  app.route({
    ...invoicesContract.items,
    handler: handlers.items,
  });

  app.route({
    ...invoicesContract.replaceItems,
    handler: handlers.replaceItems,
  });

  app.route({
    ...invoicesContract.finalize,
    handler: handlers.finalize,
  });

  app.route({
    ...invoicesContract.void,
    handler: handlers.void,
  });

  app.route({
    ...invoicesContract.markUncollectible,
    handler: handlers.markUncollectible,
  });

  app.route({
    ...invoicesContract.balance,
    handler: handlers.balance,
  });

  app.route({
    ...invoicesContract.payments,
    handler: handlers.payments,
  });
};
