import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import {
  type PaymentCallbackParams,
  paymentCallbacksContract,
} from "@software/contract";
import { MAX_CALLBACK_BODY_BYTES } from "@software/db";
import type { RateLimitMiddleware } from "../../middleware/index.js";
import { createPaymentCallbacksHandlers } from "./handlers.js";
import { registerCallbackBodyParser } from "./parser.js";
import type { PaymentCallbacksService } from "./service.js";

export interface PaymentCallbacksRoutesOptions {
  service: PaymentCallbacksService;

  /** Dedicated callback limiter, invoked before buffering the body. */
  rateLimit: RateLimitMiddleware;
}

export const paymentCallbacksRoutes:
  FastifyPluginAsyncZod<PaymentCallbacksRoutesOptions> = async (
    app,
    { service, rateLimit },
  ) => {
    registerCallbackBodyParser(app);

    const handlers = createPaymentCallbacksHandlers(service);
    const contract = paymentCallbacksContract.receive;

    app.route<{
      Params: PaymentCallbackParams;
      Body: Buffer;
    }>({
      ...contract,

      bodyLimit: MAX_CALLBACK_BODY_BYTES,

      config: {
        ...contract.config,
        cacheControl: "no-store",
      },

      onRequest: (request, reply) =>
        rateLimit(request, reply, {
          bucket: "callbacks:payments",
        }),

      logSerializers: {
        req: () => ({
          method: contract.method,
          url: contract.url,
        }),
      },

      handler: handlers.receive,
    });
  };