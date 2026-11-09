import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { webhooksContract } from "@software/contract";
import { createWebhooksHandlers } from "./handlers.js";
import type { WebhooksService } from "./service.js";

export interface WebhooksRoutesOptions {
  service: WebhooksService;
}
export const webhooksRoutes: FastifyPluginAsyncZod<WebhooksRoutesOptions> = async (
  app,
  { service },
) => {
  const handlers = createWebhooksHandlers(service);
  app.route({ ...webhooksContract.create, handler: handlers.create });
  app.route({ ...webhooksContract.list, handler: handlers.list });
  app.route({ ...webhooksContract.get, handler: handlers.get });
  app.route({ ...webhooksContract.update, handler: handlers.update });
  app.route({ ...webhooksContract.remove, handler: handlers.remove });
  app.route({ ...webhooksContract.rotateSecret, handler: handlers.rotateSecret });
  app.route({ ...webhooksContract.deliveries, handler: handlers.deliveries });
  app.route({ ...webhooksContract.delivery, handler: handlers.delivery });
  app.route({ ...webhooksContract.retry, handler: handlers.retry });
};
