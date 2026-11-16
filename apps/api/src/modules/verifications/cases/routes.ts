import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import {
  IDEMPOTENCY_KEY_HEADER,
  type VerificationCaseStreamEvent,
  verificationCallbacksContract,
  verificationCasesContract,
} from "@software/contract";
import { sendSseEvents } from "../../../http/index.js";
import type { RateLimitMiddleware } from "../../../middleware/index.js";
import type { VerificationCasesService } from "./service.js";

export const verificationCasesRoutes: FastifyPluginAsyncZod<{
  service: VerificationCasesService;
}> = async (app, { service }) => {
  const shutdown = new AbortController();

  app.addHook("preClose", async () => {
    shutdown.abort(new Error("Verification streams are shutting down"));
  });
  app.route({
    ...verificationCasesContract.start,
    config: { ...verificationCasesContract.start.config, cacheControl: "no-store" },
    handler: async (req, reply) => {
      const value = await service.start(req.auth, req.body, req.headers[IDEMPOTENCY_KEY_HEADER]);
      reply.code(202);
      return value;
    },
  });
  app.route({
    ...verificationCasesContract.get,
    config: { ...verificationCasesContract.get.config, cacheControl: "no-store" },
    handler: (req) => service.get(req.auth, req.params.verificationId),
  });
  app.route({
    ...verificationCasesContract.stream,
    config: {
      ...verificationCasesContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "verifications:stream" },
    },
    handler: (req, reply) =>
      sendSseEvents<VerificationCaseStreamEvent>(req, reply, {
        open: (signal) => service.stream(req.auth ?? null, req.params.verificationId, signal),
        failure: {
          type: "verification.case.stream.error",
          data: { code: "stream_unavailable" },
        },
        shutdownSignal: shutdown.signal,
      }),
  });
  app.route({
    ...verificationCasesContract.kyb,
    config: { ...verificationCasesContract.kyb.config, cacheControl: "no-store" },
    handler: (req) => service.kyb(req.auth),
  });
  app.route({
    ...verificationCasesContract.resubmit,
    config: { ...verificationCasesContract.resubmit.config, cacheControl: "no-store" },
    handler: async (req, reply) => {
      const value = await service.resubmit(
        req.auth,
        req.params.verificationId,
        req.headers[IDEMPOTENCY_KEY_HEADER],
      );
      reply.code(202);
      return value;
    },
  });
};

/** Encapsulated parser preserves exact bytes without changing other JSON routes. */
export const verificationWebhookRoutes: FastifyPluginAsyncZod<{
  service: VerificationCasesService;
  rateLimit?: RateLimitMiddleware;
}> = async (app, { service, rateLimit }) => {
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    "application/json",
    { parseAs: "buffer", bodyLimit: 262144 },
    (_req, body, done) => done(null, body),
  );
  app.route<{ Body: Buffer }>({
    ...verificationCallbacksContract.receive,
    bodyLimit: 262144,
    config: { access: { kind: "public" }, cacheControl: "no-store" },
    ...(rateLimit
      ? {
          onRequest: (request, reply) =>
            rateLimit(request, reply, { bucket: "callbacks:verifications" }),
        }
      : {}),
    logSerializers: { req: () => ({ method: "POST", url: "/webhooks/vove" }) },
    handler: async (req, reply) => {
      await service.receiveWebhook(req.body, req.headers);
      reply.code(204).send();
    },
  });
};
